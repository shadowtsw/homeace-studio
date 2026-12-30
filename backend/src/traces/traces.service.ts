import { Inject, Injectable, Logger } from "@nestjs/common";

import { asRecord } from "../common/utils/record";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import { FLOW_KIND, type FlowKind } from "../editor/editor.model";
import { orShownOfDisabled } from "../editor/disabled-stored";
import { EditorService } from "../editor/editor.service";
import { isDisabledElsewhere, toGoneError } from "../editor/flow-errors";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { namesTextHelper } from "../hidden-texts/hidden-text";
import { HiddenTextsService } from "../hidden-texts/hidden-texts.service";
import { keepVersionBefore } from "../versions/version-before";
import { VersionsService } from "../versions/versions.service";
import { flowPartOf } from "./run-config";
import { hasErrorText, toRun, type HaTrace, type TodaysFlow } from "./trace-mapper";
import { DEFAULT_STORED_TRACES } from "./traces.constants";
import type { RunHistory } from "./traces.model";

const FLOW_KINDS: readonly string[] = [FLOW_KIND.automation, FLOW_KIND.script];

export type KeepRunsOptions = {
  entityId: string;
  count: number;
};

/** The runs HA kept of an automation or script (docs/api.md). */
@Injectable()
export class TracesService {
  private readonly logger = new Logger(TracesService.name);

  constructor(
    private readonly ha: HaConnectionService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly flows: EditorService,
    private readonly versions: VersionsService,
    private readonly hiddenTexts: HiddenTextsService,
  ) {}

  /**
   * Lets HA keep more runs: sets `trace.stored_traces` in the flow's config file, nothing else.
   * The state before stays as a version of its own, also right after a save in HomeAce (the way
   * back; Session 152). The user asked for it, so a version that fails does not hold it up.
   *
   * @throws BadRequestException `FLOW_NOT_EDITABLE` for flows outside automations.yaml / scripts.yaml.
   */
  async keepRuns({ entityId, count }: KeepRunsOptions): Promise<{ storedTraces: number }> {
    const { kind, key } = await this.flows.requireStoredFlow(entityId);
    const stored = (await this.editor.loadStoredConfig({ kind, key })) ?? {};
    const trace = asRecord(stored.trace);

    await keepVersionBefore({ versions: this.versions, entityId, logger: this.logger });
    await this.editor.saveConfig({
      kind,
      key,
      config: {
        ...stored,
        trace: { ...trace, stored_traces: count },
      },
    });
    // HomeAce changed the config, not someone outside HomeAce: its version says so (never throws)
    await this.versions.recordSaved({ entityId });

    return { storedTraces: count };
  }

  /**
   * The runs HA kept. A flow disabled in HA is not set up, so HA does not hand out its config, but
   * it still has the runs it made before: they are listed with what its file says (0.17.3, Fund
   * 110).
   *
   * One that is disabled and in no file HomeAce can read (a package) shows its runs too, with HA's
   * usual number of kept runs.
   *
   * @throws NotFoundException `FLOW_GONE` when HA does not find the flow (deleted, reloading).
   */
  async forEntity(entityId: string): Promise<RunHistory> {
    const kind = entityId.split(".")[0] ?? "";
    if (!FLOW_KINDS.includes(kind))
      return { entityId, storedTraces: 0, todaysConfig: null, runs: [] };

    const ref = { kind: kind as FlowKind, entityId };
    // As the flow tab shows it: one disabled in HA filled in from its blueprint, like HA runs it
    const config = await orShownOfDisabled(this.editor, ref, this.editor.loadConfig(ref)).catch(
      async (error: unknown) => {
        if (!isDisabledElsewhere(error)) throw toGoneError(error, entityId);
        // Disabled and in no file HomeAce can read (Fund 116): HA still has the runs it made
        // before, filed under the id the registry knows
        const id = (await this.editor.loadRegistryEntries([entityId]))[entityId]?.unique_id;
        return id ? { id } : {};
      },
    );
    const storedTraces = storedTracesOf(config);
    // HA files runs under the automation id or the script key; without one it keeps none.
    const itemId = await this.editor.loadStorageKey({ ...ref, config });
    if (!itemId) return { entityId, storedTraces, todaysConfig: config, runs: [] };

    const summaries = await this.ha.call<HaTrace[]>({
      type: HA_COMMAND.traceList,
      payload: {
        domain: kind,
        item_id: itemId,
      },
    });
    // Each run says whether it ran this flow; an older one must not mark today's blocks (0.17.3)
    const today: TodaysFlow = { kind: ref.kind, part: flowPartOf({ kind: ref.kind, config }) };
    const traces = await Promise.all(
      summaries.map((summary) => this.loadTrace({ domain: kind, itemId, summary })),
    );
    const isHiddenAsked = namesTextHelper(traces) || traces.some(hasErrorText);
    const hidden = isHiddenAsked ? await this.hiddenTexts.inRuns() : {};
    const runs = traces.map((trace) => toRun(trace, { today, ...hidden }));

    return {
      entityId,
      storedTraces,
      todaysConfig: config,
      runs: runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    };
  }

  /**
   * The full run; when HA dropped it meanwhile, the summary has to do (it has no config, so the
   * run cannot say whether it ran today's flow).
   */
  private async loadTrace({
    domain,
    itemId,
    summary,
  }: {
    domain: string;
    itemId: string;
    summary: HaTrace;
  }): Promise<HaTrace> {
    try {
      return await this.ha.call<HaTrace>({
        type: HA_COMMAND.traceGet,
        payload: {
          domain,
          item_id: itemId,
          run_id: summary.run_id,
        },
      });
    } catch {
      return summary;
    }
  }
}

function storedTracesOf(config: Record<string, unknown>): number {
  const value = asRecord(config.trace).stored_traces;

  return typeof value === "number" && value > 0 ? value : DEFAULT_STORED_TRACES;
}
