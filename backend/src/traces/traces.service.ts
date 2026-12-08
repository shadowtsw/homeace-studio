import { Inject, Injectable } from "@nestjs/common";

import { asRecord } from "../common/utils/record";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import { FLOW_KIND, type FlowKind } from "../editor/editor.model";
import { EditorService } from "../editor/editor.service";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { VersionsService } from "../versions/versions.service";
import { toRun, type HaTrace } from "./trace-mapper";
import { DEFAULT_STORED_TRACES } from "./traces.constants";
import type { Run, RunHistory } from "./traces.model";

const FLOW_KINDS: readonly string[] = [FLOW_KIND.automation, FLOW_KIND.script];
const TRACE_RUNNING = "running";

export type KeepRunsOptions = {
  entityId: string;
  count: number;
};

/** The runs HA kept of an automation or script (docs/api.md). */
@Injectable()
export class TracesService {
  constructor(
    private readonly ha: HaConnectionService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly flows: EditorService,
    private readonly versions: VersionsService,
  ) {}

  /**
   * Lets HA keep more runs: sets `trace.stored_traces` in the flow's config file, nothing else.
   *
   * @throws BadRequestException `FLOW_NOT_EDITABLE` for flows outside automations.yaml / scripts.yaml.
   */
  async keepRuns({ entityId, count }: KeepRunsOptions): Promise<{ storedTraces: number }> {
    const { kind, key } = await this.flows.requireStoredFlow(entityId);
    const stored = (await this.editor.loadStoredConfig({ kind, key })) ?? {};
    const trace = asRecord(stored.trace);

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

  async forEntity(entityId: string): Promise<RunHistory> {
    const kind = entityId.split(".")[0] ?? "";
    if (!FLOW_KINDS.includes(kind)) return { entityId, storedTraces: 0, runs: [] };

    const config = await this.editor.loadConfig({ kind: kind as FlowKind, entityId });
    const storedTraces = storedTracesOf(config);
    // HA files runs under the automation id or the script key; without one it keeps none.
    const itemId = await this.editor.loadStorageKey({ kind: kind as FlowKind, entityId, config });
    if (!itemId) return { entityId, storedTraces, runs: [] };

    const summaries = await this.ha.call<HaTrace[]>({
      type: HA_COMMAND.traceList,
      payload: {
        domain: kind,
        item_id: itemId,
      },
    });
    const runs = await Promise.all(
      summaries.map((summary) => this.loadRun({ domain: kind, itemId, summary })),
    );

    return {
      entityId,
      storedTraces,
      runs: runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    };
  }

  /**
   * Which of these automations and scripts are in a run right now; saving one ends that run
   * (probe11/12). HA leaves an automation's `current` at 0 while it runs (HA check, 08.12.), so a run
   * counts when HA lists its trace as running; HA's state stays as a second source.
   */
  async runningOf(entityIds: readonly string[]): Promise<string[]> {
    if (entityIds.length === 0) return [];
    const [fromStates, registry, traces] = await Promise.all([
      this.flows.runningOf(entityIds),
      this.editor.loadRegistryEntries([...entityIds]),
      this.runningTraces(entityIds),
    ]);
    // HA files runs under the automation id / script key, which is the registry unique_id
    const inRun = new Set(traces.map((trace) => `${trace.domain}:${trace.item_id}`));
    const running = new Set(fromStates);
    for (const entityId of entityIds) {
      const entry = registry[entityId];
      if (entry && inRun.has(`${entry.platform}:${entry.unique_id}`)) running.add(entityId);
    }

    return entityIds.filter((entityId) => running.has(entityId));
  }

  /** The runs in progress, only of the domains asked for; without traces there are none. */
  private async runningTraces(entityIds: readonly string[]): Promise<HaTrace[]> {
    const domains = FLOW_KINDS.filter((domain) =>
      entityIds.some((entityId) => entityId.startsWith(`${domain}.`)),
    );
    const perKind = await Promise.all(
      domains.map((domain) =>
        this.ha
          .call<HaTrace[]>({ type: HA_COMMAND.traceList, payload: { domain } })
          .then((traces) => traces.map((trace) => ({ domain, ...trace })))
          .catch((): HaTrace[] => []),
      ),
    );

    return perKind.flat().filter((trace) => trace.state === TRACE_RUNNING);
  }

  /** The full run; when HA dropped it meanwhile, the summary has to do. */
  private async loadRun({
    domain,
    itemId,
    summary,
  }: {
    domain: string;
    itemId: string;
    summary: HaTrace;
  }): Promise<Run> {
    try {
      const trace = await this.ha.call<HaTrace>({
        type: HA_COMMAND.traceGet,
        payload: {
          domain,
          item_id: itemId,
          run_id: summary.run_id,
        },
      });
      return toRun(trace);
    } catch {
      return toRun(summary);
    }
  }
}

function storedTracesOf(config: Record<string, unknown>): number {
  const value = asRecord(config.trace).stored_traces;

  return typeof value === "number" && value > 0 ? value : DEFAULT_STORED_TRACES;
}
