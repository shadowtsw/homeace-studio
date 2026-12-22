import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { EntriesService } from "../entries/entries.service";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaArea, HaEntityRegistryEntry } from "../ha/ha.types";
import { LiveService } from "../live/live.service";
import type { HaTrace } from "../traces/trace-mapper";
import { nameInFileStub } from "../entries/names/name-in-file.stub";
import { HomeSnapshotService, type HomeSnapshot } from "./home-snapshot.service";

type Deferred = { promise: Promise<HaArea[]>; resolve: (areas: HaArea[]) => void };

function deferred(): Deferred {
  let resolve: (areas: HaArea[]) => void = () => undefined;
  const promise = new Promise<HaArea[]>((done) => (resolve = done));

  return { promise, resolve };
}

const area = (id: string): HaArea => ({ area_id: id, name: id }) as HaArea;
const areaIds = (snapshot: HomeSnapshot): string[] => snapshot.areas.map((item) => item.area_id);

/** A snapshot over an empty home whose areas the test sets or holds back. */
function setup() {
  let areas: HaArea[] = [];
  const held: Deferred[] = [];
  const reads = { count: 0 };
  const ha = {
    call: ({ type }: { type: string }) => {
      if (type !== HA_COMMAND.areaRegistryList) return Promise.resolve([]);
      reads.count++;
      return held.shift()?.promise ?? Promise.resolve(areas);
    },
  } as unknown as HaConnectionService;
  const entries = { findAll: () => Promise.resolve([]) } as unknown as EntriesService;
  const editor = { loadStates: () => Promise.resolve([]) } as unknown as EditorRepository;
  const live = new LiveService(ha);
  const names = nameInFileStub();
  const snapshots = new HomeSnapshotService(entries, ha, editor, () => 0, live, names);
  snapshots.onModuleInit();

  return {
    snapshots,
    names,
    live,
    reads,
    setAreas: (next: HaArea[]) => (areas = next),
    /** The next read of the areas waits until the test resolves it. */
    holdAreas: (): Deferred => {
      const next = deferred();
      held.push(next);
      return next;
    },
  };
}

type SummaryOptions = { itemId: string; start: string; execution: string; error?: string };

/** A run as HA lists it: without its steps. */
function summary({ itemId, start, execution, error }: SummaryOptions): HaTrace {
  return {
    run_id: `${itemId}-${start}`,
    item_id: itemId,
    state: "stopped",
    script_execution: execution,
    last_step: null,
    timestamp: { start, finish: start },
    ...(error && { error }),
  } as HaTrace;
}

/** A home with one automation and one script; like HA, it lists the runs of one domain only. */
function setupRuns(runs: Record<string, HaTrace[]>) {
  const registry = [
    { entity_id: "automation.light", platform: "automation", unique_id: "17" },
    { entity_id: "script.night", platform: "script", unique_id: "good_night" },
  ] as HaEntityRegistryEntry[];
  const listRuns = (domain: unknown): Promise<HaTrace[]> => {
    if (typeof domain !== "string") return Promise.reject(new Error("id at 'domain'. Got None"));
    const list = runs[domain];
    return list
      ? Promise.resolve(list.map((run) => ({ ...run, domain })))
      : Promise.reject(new Error("unknown command"));
  };
  const ha = {
    call: ({ type, payload }: { type: string; payload?: Record<string, unknown> }) => {
      if (type === HA_COMMAND.traceList) return listRuns(payload?.domain);
      return Promise.resolve(type === HA_COMMAND.entityRegistryList ? registry : []);
    },
  } as unknown as HaConnectionService;
  const entries = { findAll: () => Promise.resolve([]) } as unknown as EntriesService;
  const editor = { loadStates: () => Promise.resolve([]) } as unknown as EditorRepository;

  return new HomeSnapshotService(
    entries,
    ha,
    editor,
    () => 0,
    new LiveService(ha),
    nameInFileStub(),
  );
}

describe("HomeSnapshotService: the newest runs", () => {
  it("asks HA for the runs of automations and of scripts, and keeps the newest of each", async () => {
    const snapshots = setupRuns({
      automation: [
        summary({ itemId: "17", start: "2026-11-30T10:00:00+00:00", execution: "error" }),
        summary({ itemId: "17", start: "2026-11-30T11:00:00+00:00", execution: "finished" }),
      ],
      script: [
        summary({
          itemId: "good_night",
          start: "2026-11-30T09:00:00+00:00",
          execution: "error",
          error: "Action light.no not found",
        }),
      ],
    });

    const { lastRuns } = await snapshots.get();

    expect(lastRuns.get("automation.light")).toEqual({
      startedAt: "2026-11-30T11:00:00+00:00",
      result: "finished",
      error: null,
    });
    expect(lastRuns.get("script.night")).toEqual({
      startedAt: "2026-11-30T09:00:00+00:00",
      result: "error",
      error: "Action light.no not found",
    });
  });

  it("keeps the runs of the other kind when HA refuses one, and works without run history", async () => {
    const run = summary({ itemId: "17", start: "2026-11-30T10:00:00+00:00", execution: "error" });

    const snapshot = await setupRuns({ automation: [run] }).get();

    expect([...snapshot.lastRuns.keys()]).toEqual(["automation.light"]);
    expect((await setupRuns({}).get()).lastRuns.size).toBe(0);
  });
});

describe("HomeSnapshotService", () => {
  it("shares a snapshot and reads again at once after a change, not only after the burst", async () => {
    const { snapshots, live, setAreas } = setup();
    setAreas([area("kitchen")]);
    expect(areaIds(await snapshots.get())).toEqual(["kitchen"]);

    setAreas([]);
    expect(areaIds(await snapshots.get())).toEqual(["kitchen"]);

    live.notify();
    expect(areaIds(await snapshots.get())).toEqual([]);
  });

  it("reads again at once after HomeAce wrote a name into a file (0.17.3, question 4b)", async () => {
    const { snapshots, names, setAreas } = setup();
    setAreas([area("kitchen")]);
    await snapshots.get();

    setAreas([]);
    names.written$.next("script.flur");
    expect(areaIds(await snapshots.get())).toEqual([]);
  });

  it("reads one after the other: changes during a read start one more read, not one each", async () => {
    const { snapshots, live, holdAreas, reads } = setup();
    const first = holdAreas();
    const before = snapshots.get();

    // Three changes, each followed by a request, while the first read is still running (A4-01)
    const later: Promise<HomeSnapshot>[] = [];
    for (let change = 0; change < 3; change++) {
      live.notify();
      later.push(snapshots.get());
    }
    expect(reads.count).toBe(1);

    first.resolve([area("old")]);
    expect(areaIds(await before)).toEqual(["old"]);
    const results = await Promise.all(later);

    expect(reads.count).toBe(2);
    expect(results.map(areaIds)).toEqual([[], [], []]);
  });

  it("neither keeps nor shares a read that started before a change", async () => {
    const { snapshots, live, holdAreas } = setup();
    const first = holdAreas();
    const before = snapshots.get();

    live.notify();
    const second = holdAreas();
    const after = snapshots.get();
    first.resolve([area("old")]);
    second.resolve([area("new")]);

    expect(areaIds(await before)).toEqual(["old"]);
    expect(areaIds(await after)).toEqual(["new"]);
    expect(areaIds(await snapshots.get())).toEqual(["new"]);
  });
});
