import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";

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
import { toRun, type HaTrace } from "../traces/trace-mapper";
import type { RunResult } from "../traces/traces.model";
import { SNAPSHOT_CACHE_MS, SNAPSHOT_CLOCK } from "./snapshot.constants";

/** The newest run HA kept of an automation or script. */
export type LastRun = { startedAt: string; result: RunResult; error: string | null };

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
  /** Config of every automation and script that could be read, by entity ID. */
  configs: ReadonlyMap<string, unknown>;
  /** Newest run of every automation and script HA kept runs of, by entity ID. */
  lastRuns: ReadonlyMap<string, LastRun>;
};

const FLOW_KINDS: readonly FlowKind[] = [FLOW_KIND.automation, FLOW_KIND.script];

/** A read in progress, with the generation of the data it started on. */
type RunningRead = { generation: number; snapshot: Promise<HomeSnapshot> };

const ignore = (): undefined => undefined;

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
  ) {}

  /**
   * Anything that changes in HA makes the next request read again, at once and not only after the
   * burst of events, so a request right after a change never gets the old data.
   */
  onModuleInit(): void {
    this.live.eachChange$.subscribe(() => this.invalidate());
    // HA may answer before it reloaded the entry: a name HomeAce wrote counts at once (0.17.3)
    this.names.written$.subscribe(() => this.invalidate());
  }

  invalidate(): void {
    this.cached = null;
    this.generation++;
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
    const read: RunningRead = {
      generation,
      snapshot: this.readAndKeep({ now: this.clock(), generation }).finally(() => {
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
    const flows = entries.filter((entry) => (FLOW_KINDS as readonly string[]).includes(entry.kind));
    const configs = new Map<string, unknown>();

    await Promise.all(
      flows.map(async (entry) => {
        try {
          configs.set(
            entry.entityId,
            await this.editor.loadConfig({
              kind: entry.kind as FlowKind,
              entityId: entry.entityId,
            }),
          );
        } catch {
          // A flow HA cannot hand out (e.g. broken YAML) is simply left out.
        }
      }),
    );

    return {
      at: now,
      entries,
      states,
      registry,
      devices,
      areas,
      configs,
      lastRuns: lastRunsOf({ traces, registry }),
    };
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
}: {
  traces: (HaTrace & { domain?: string; item_id?: string })[];
  registry: HaEntityRegistryEntry[];
}): Map<string, LastRun> {
  const entityOf = new Map(
    registry.map((entry) => [`${entry.platform}:${entry.unique_id}`, entry.entity_id]),
  );
  const result = new Map<string, LastRun>();

  for (const trace of traces) {
    const entityId = entityOf.get(`${trace.domain}:${trace.item_id}`);
    if (!entityId || (result.get(entityId)?.startedAt ?? "") > trace.timestamp.start) continue;

    const run = toRun(trace);
    result.set(entityId, { startedAt: run.startedAt, result: run.result, error: run.error });
  }

  return result;
}
