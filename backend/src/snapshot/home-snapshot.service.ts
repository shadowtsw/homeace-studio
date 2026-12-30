import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";

import { DisabledFlowFiles } from "../editor/disabled-flow-files";
import { filledOf } from "../editor/disabled-stored";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import { FLOW_KIND, type FlowKind } from "../editor/editor.model";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { Entry } from "../entries/entry.model";
import { EntriesService } from "../entries/entries.service";
import { NameInFileService } from "../entries/names/name-in-file.service";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaArea, HaDevice, HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import { LiveService } from "../live/live.service";
import { hiddenInRunsOf, type HiddenInRuns } from "../hidden-texts/hidden-text";
import { shownError, type ShownError } from "../traces/hidden-run-values";
import { toRun, type HaTrace } from "../traces/trace-mapper";
import type { RunResult } from "../traces/traces.model";
import { MINUTE_READING_MAX_AGE_MS, SNAPSHOT_CACHE_MS, SNAPSHOT_CLOCK } from "./snapshot.constants";

/** The newest run HA kept of an automation or script. */
export type LastRun = ShownError & { startedAt: string; result: RunResult };

/**
 * Everything the check-up, the dependencies and the area view read at once, taken at one moment.
 */
export type HomeSnapshot = {
  /** When it was read (ms since epoch). */
  at: number;
  entries: Entry[];
  states: HaState[];
  registry: HaEntityRegistryEntry[];
  devices: HaDevice[];
  areas: HaArea[];
  /** Config of every automation and script HA has set up and could hand out, by entity ID. */
  configs: ReadonlyMap<string, unknown>;
  /**
   * What HA would run of the automations and scripts disabled in HA (registry `disabled_by`), read
   * from their files (0.17.3, Fund 111; see `shownOfDisabled`): HA does not set them up, so they
   * are not in `configs`. Whoever reads them does so on purpose: the dependencies and the entity ID
   * references do, the check-up does not ({@link withDisabled}).
   */
  disabledConfigs: ReadonlyMap<string, unknown>;
  /**
   * The same flows as their files have them (`DisabledFlowFiles`), a blueprint not filled in: who
   * asks which blueprint a disabled flow runs on reads it here, not the file a second time.
   */
  disabledStored: ReadonlyMap<string, Record<string, unknown>>;
  /**
   * The automations and scripts disabled in HA that no file HA hands out has (a package, another
   * YAML file; 0.17.3, Fund 116), by entity ID: HomeAce cannot read what they use. Who lists users
   * says so instead of leaving them out without a word (`unreadFlowsOf`).
   */
  disabledUnread: readonly string[];
  /**
   * Those whose file HA did not hand out this time (time limit, answer too large, an error of HA):
   * not read either, but not "in no file"; only HA's answer "not found" says that.
   */
  disabledFailed: readonly string[];
  /** Newest run of every automation and script HA kept runs of, by entity ID. */
  lastRuns: ReadonlyMap<string, LastRun>;
};

const FLOW_KINDS: readonly FlowKind[] = [FLOW_KIND.automation, FLOW_KIND.script];

/** A read in progress: when it began, and the generation of the data it started on. */
type RunningRead = { at: number; generation: number; snapshot: Promise<HomeSnapshot> };

const ignore = (): undefined => undefined;

/** The flow configs of a snapshot with those of the flows disabled in HA, for who counts them too. */
export function withDisabled(
  snapshot: Pick<HomeSnapshot, "configs" | "disabledConfigs">,
): ReadonlyMap<string, unknown> {
  return new Map([...snapshot.configs, ...snapshot.disabledConfigs]);
}

/** Reads entries, states, registry and every flow config from HA, shared for a short while. */
@Injectable()
export class HomeSnapshotService implements OnModuleInit {
  private cached: HomeSnapshot | null = null;
  private running: RunningRead | null = null;
  /**
   * The read that starts once the running one is done, for requests after a change: one after the
   * other, never side by side, however many changes come (review A4-01).
   */
  private waiting: Promise<HomeSnapshot> | null = null;
  /** Counts the changes; a read that started before one is neither kept nor shared. */
  private generation = 0;

  constructor(
    private readonly entries: EntriesService,
    private readonly ha: HaConnectionService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    @Inject(SNAPSHOT_CLOCK) private readonly clock: () => number,
    private readonly live: LiveService,
    private readonly names: NameInFileService,
    private readonly disabledFiles: DisabledFlowFiles,
  ) {}

  /**
   * Anything that changes in HA makes the next request read again, at once and not only after the
   * burst of events, so a request right after a change never gets the old data.
   */
  onModuleInit(): void {
    this.live.eachChange$.subscribe(() => this.invalidate());
    // HA may answer before it reloaded the entry: a name HomeAce wrote counts at once (0.17.3)
    this.names.written$.subscribe(() => this.invalidate());
    // The file of a flow disabled in HA may have changed: no state and no registry event says so
    this.disabledFiles.changed$.subscribe(() => this.invalidate());
  }

  invalidate(): void {
    this.cached = null;
    this.generation++;
  }

  /** A page's minute has struck: what it reads next is at most {@link MINUTE_READING_MAX_AGE_MS} old. */
  renew(): void {
    const newest = this.running ?? this.cached;
    if (newest && this.clock() - newest.at > MINUTE_READING_MAX_AGE_MS) this.invalidate();
  }

  /**
   * The current snapshot. Requests during a read share it, unless something changed meanwhile; then
   * they share one read that starts when the running one is done, with the data as it is then.
   */
  get(): Promise<HomeSnapshot> {
    const now = this.clock();

    if (this.cached && now - this.cached.at < SNAPSHOT_CACHE_MS)
      return Promise.resolve(this.cached);

    if (!this.running) return this.start().snapshot;
    if (this.running.generation === this.generation) return this.running.snapshot;

    this.waiting ??= this.running.snapshot.catch(ignore).then(() => {
      this.waiting = null;
      return this.start().snapshot;
    });
    return this.waiting;
  }

  /** Starts a read on the data as it is now. */
  private start(): RunningRead {
    const generation = this.generation;
    const at = this.clock();
    const read: RunningRead = {
      at,
      generation,
      snapshot: this.readAndKeep({ now: at, generation }).finally(() => {
        if (this.running === read) this.running = null;
      }),
    };
    this.running = read;
    return read;
  }

  /** Reads and keeps the result, unless something changed while reading (it may be old then). */
  private async readAndKeep({
    now,
    generation,
  }: {
    now: number;
    generation: number;
  }): Promise<HomeSnapshot> {
    const snapshot = await this.read(now);
    if (generation === this.generation) this.cached = snapshot;
    return snapshot;
  }

  private async read(now: number): Promise<HomeSnapshot> {
    const [entries, states, registry, devices, areas, traces] = await Promise.all([
      this.entries.findAll(),
      this.editor.loadStates(),
      this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
      this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList }),
      this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList }),
      this.loadTraces(),
    ]);
    const registered = new Map(registry.map((entry) => [entry.entity_id, entry]));
    const flows = entries
      .filter((entry) => (FLOW_KINDS as readonly string[]).includes(entry.kind))
      .map((entry) => ({ kind: entry.kind as FlowKind, entityId: entry.entityId }));
    // Only the registry tells who is disabled in HA, never a state
    const isDisabled = (flow: { entityId: string }): boolean =>
      Boolean(registered.get(flow.entityId)?.disabled_by);
    const configs = new Map<string, unknown>();

    const [, disabled] = await Promise.all([
      Promise.all(
        flows
          .filter((flow) => !isDisabled(flow))
          .map(async (flow) => {
            try {
              configs.set(flow.entityId, await this.editor.loadConfig(flow));
            } catch {
              // A flow HA cannot hand out (e.g. broken YAML) is simply left out.
            }
          }),
      ),
      this.readDisabled(registry),
    ]);

    return {
      at: now,
      entries,
      states,
      registry,
      devices,
      areas,
      configs,
      disabledConfigs: disabled.shown,
      disabledStored: disabled.stored,
      disabledUnread: flows
        .filter((flow) => isDisabled(flow) && !disabled.stored.has(flow.entityId))
        .filter((flow) => !disabled.failed.has(flow.entityId))
        .map((flow) => flow.entityId),
      disabledFailed: flows
        .filter((flow) => isDisabled(flow) && disabled.failed.has(flow.entityId))
        .map((flow) => flow.entityId),
      lastRuns: lastRunsOf({
        traces,
        registry,
        configOf: (entityId) => configs.get(entityId) ?? disabled.shown.get(entityId),
        hidden: hiddenInRunsOf(states),
      }),
    };
  }

  /**
   * The flows disabled in HA: as their files have them (kept while the files stay as they are, see
   * `DisabledFlowFiles`), and as HA would run them (a blueprint filled in with its values; where HA
   * cannot fill it, the stored one). One whose file does not have it (a package, another YAML
   * file) is left out; one HA did not hand out is in `failed`.
   */
  private async readDisabled(registry: readonly HaEntityRegistryEntry[]): Promise<{
    stored: Map<string, Record<string, unknown>>;
    shown: Map<string, unknown>;
    failed: ReadonlySet<string>;
  }> {
    const { stored, failed } = await this.disabledFiles.filesOf(registry);
    const shown = await Promise.all(
      [...stored].map(async ([entityId, config]) => {
        const kind = entityId.startsWith(`${FLOW_KIND.script}.`)
          ? FLOW_KIND.script
          : FLOW_KIND.automation;
        const filled = await filledOf(this.editor, { kind, stored: config });
        return [entityId, filled ?? config] as const;
      }),
    );

    return { stored, shown: new Map(shown), failed: new Set(failed) };
  }

  /** The runs of every automation and script; HA lists them one domain at a time. */
  private async loadTraces(): Promise<HaTrace[]> {
    const perKind = await Promise.all(
      FLOW_KINDS.map((domain) =>
        this.ha
          .call<HaTrace[]>({ type: HA_COMMAND.traceList, payload: { domain } })
          // Without the trace integration there is simply no run history.
          .catch((): HaTrace[] => []),
      ),
    );

    return perKind.flat();
  }
}

/** HA files runs under the automation id / script key, which is the registry unique_id. */
function lastRunsOf({
  traces,
  registry,
  configOf,
  hidden,
}: {
  traces: (HaTrace & { domain?: string; item_id?: string })[];
  registry: HaEntityRegistryEntry[];
  configOf: (entityId: string) => unknown;
  hidden: HiddenInRuns;
}): Map<string, LastRun> {
  const entityOf = new Map(
    registry.map((entry) => [`${entry.platform}:${entry.unique_id}`, entry.entity_id]),
  );
  const result = new Map<string, LastRun>();

  for (const trace of traces) {
    const entityId = entityOf.get(`${trace.domain}:${trace.item_id}`);
    if (!entityId || (result.get(entityId)?.startedAt ?? "") > trace.timestamp.start) continue;

    const run = toRun(trace, hidden);
    // The list of runs comes without the flow HA ran, today's tells whether it has a password helper
    const error = shownError({ ...run, config: configOf(entityId), ...hidden });
    result.set(entityId, { startedAt: run.startedAt, result: run.result, ...error });
  }

  return result;
}
