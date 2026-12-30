import { Logger } from "@nestjs/common";

import { DisabledFlowFiles } from "../editor/disabled-flow-files";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { EntriesService } from "../entries/entries.service";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaArea, HaEntityRegistryEntry } from "../ha/ha.types";
import { LiveService } from "../live/live.service";
import type { HaTrace } from "../traces/trace-mapper";
import { nameInFileStub } from "../entries/names/name-in-file.stub";
import { HomeSnapshotService, type HomeSnapshot } from "./home-snapshot.service";
import { MINUTE_READING_MAX_AGE_MS } from "./snapshot.constants";
import { unreadFlowsOf } from "./unread-flows";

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
  const clock = { now: 0 };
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
  const snapshots = new HomeSnapshotService(
    entries,
    ha,
    editor,
    () => clock.now,
    live,
    names,
    new DisabledFlowFiles(editor, ha),
  );
  snapshots.onModuleInit();

  return {
    snapshots,
    clock,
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
    new DisabledFlowFiles(editor, ha),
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

  // Counter-review 292: a lamp out of reach could take 80 s, the minute got a reading of 20 s ago
  it("for the minute of a page, only a reading of at most 5 s counts as current", async () => {
    const { snapshots, setAreas, clock } = setup();
    setAreas([area("old")]);
    await snapshots.get();
    setAreas([area("new")]);

    clock.now = MINUTE_READING_MAX_AGE_MS;
    snapshots.renew();
    expect(areaIds(await snapshots.get())).toEqual(["old"]);

    clock.now += 1;
    expect(areaIds(await snapshots.get())).toEqual(["old"]);
    snapshots.renew();
    expect(areaIds(await snapshots.get())).toEqual(["new"]);
  });

  it("several pages whose minute strikes during one read share it, unless it began long ago", async () => {
    const { snapshots, holdAreas, reads, clock } = setup();
    await snapshots.get();
    clock.now = 60_000;
    const slow = holdAreas();
    snapshots.renew();
    const first = snapshots.get();

    clock.now += 1_000;
    snapshots.renew();
    const second = snapshots.get();
    clock.now += MINUTE_READING_MAX_AGE_MS;
    snapshots.renew();
    const third = snapshots.get();
    slow.resolve([area("slow")]);

    expect(areaIds(await second)).toEqual(areaIds(await first));
    expect(areaIds(await third)).toEqual([]);
    expect(reads.count).toBe(3);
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

// Fund 111, seen on HA 2026.12.3: HA does not hand out the config of a flow disabled in HA, so the
// snapshot left it out and nobody saw what it uses. Its file still has it.
describe("HomeSnapshotService: flows disabled in HA", () => {
  const registry = [
    { entity_id: "automation.on", platform: "automation", unique_id: "1", disabled_by: null },
    { entity_id: "automation.off", platform: "automation", unique_id: "2", disabled_by: "user" },
    { entity_id: "script.off", platform: "script", unique_id: "off", disabled_by: "user" },
    { entity_id: "automation.lost", platform: "automation", unique_id: "3", disabled_by: null },
  ] as HaEntityRegistryEntry[];
  const files: Record<string, Record<string, unknown>> = {
    "automation:2": { id: "2", alias: "Off", actions: [{ action: "light.turn_on" }] },
    "automation:4": { id: "4", conditions: [{ condition: "state", entity_id: "input_text.pin" }] },
    "script:off": { alias: "Off", use_blueprint: { path: "own.yaml", input: { lamp: "light.x" } } },
  };

  function setupDisabled({
    more = [],
    traces = [],
  }: { more?: HaEntityRegistryEntry[]; traces?: object[] } = {}) {
    const answers: Record<string, unknown[]> = {
      [HA_COMMAND.entityRegistryList]: [...registry, ...more],
      [HA_COMMAND.traceList]: traces,
    };
    const ha = {
      call: ({ type }: { type: string }) => Promise.resolve(answers[type] ?? []),
    } as unknown as HaConnectionService;
    const entries = {
      findAll: () =>
        Promise.resolve(
          [...registry, ...more].map((entry) => ({
            entityId: entry.entity_id,
            kind: entry.platform,
          })),
        ),
    } as unknown as EntriesService;
    const loadConfig = jest.fn(({ entityId }: { entityId: string }) =>
      entityId === "automation.on"
        ? Promise.resolve({ id: "1", alias: "On" })
        : Promise.reject(new Error("Entity not found")),
    );
    const loadStoredConfig = jest.fn(({ kind, key }: { kind: string; key: string }) =>
      Promise.resolve(files[`${kind}:${key}`] ?? null),
    );
    const editor = {
      loadStates: () => Promise.resolve([]),
      loadConfig,
      loadStoredConfig,
      fillBlueprint: () => Promise.resolve({ sequence: [{ action: "light.turn_off" }] }),
    } as unknown as EditorRepository;
    const disabledFiles = new DisabledFlowFiles(editor, ha);
    const snapshots = new HomeSnapshotService(
      entries,
      ha,
      editor,
      () => 0,
      new LiveService(ha),
      nameInFileStub(),
      disabledFiles,
    );
    return { snapshots, loadConfig, loadStoredConfig, disabledFiles };
  }

  it("reads them from their files, apart from the flows HA has set up", async () => {
    const { snapshots, loadConfig } = setupDisabled();
    const snapshot = await snapshots.get();

    expect([...snapshot.configs.keys()]).toEqual(["automation.on"]);
    expect(Object.fromEntries(snapshot.disabledConfigs)).toEqual({
      "automation.off": files["automation:2"],
      // One from a blueprint as HA would run it: filled in, its own keys on top
      "script.off": { alias: "Off", sequence: [{ action: "light.turn_off" }] },
    });
    // Only the registry decides who is disabled: HA is not even asked for those
    expect(loadConfig.mock.calls.map(([options]) => options.entityId).sort()).toEqual([
      "automation.lost",
      "automation.on",
    ]);
  });

  it("leaves out what HA quotes in the last error of one with a password helper", async () => {
    const error = "entity x state '0815' cannot be processed";
    const run = {
      domain: "automation",
      state: "stopped",
      timestamp: { start: "2026", finish: null },
    };
    const traces = ["1", "4"].map((item_id) => ({ ...run, run_id: item_id, item_id, error }));
    const more = [
      { entity_id: "automation.pin", platform: "automation", unique_id: "4", disabled_by: "user" },
    ] as HaEntityRegistryEntry[];

    const { lastRuns } = await setupDisabled({ more, traces }).snapshots.get();

    expect(lastRuns.get("automation.pin")).toMatchObject({
      error: "entity x state '…' cannot be processed",
      isErrorHidden: true,
    });
    expect(lastRuns.get("automation.on")?.error).toBe(error);
    expect(lastRuns.get("automation.on")).not.toHaveProperty("isErrorHidden");
  });

  // Fund 4 of the counter-review: every snapshot read every disabled flow from its file again, and
  // HA parses the whole file for each (50 disabled in a file of 300 KB: 4.5 s instead of 0.7 s)
  it("reads each of them once and keeps it for the next snapshots", async () => {
    const { snapshots, loadStoredConfig } = setupDisabled();
    await snapshots.get();

    snapshots.invalidate();
    const next = await snapshots.get();

    expect(loadStoredConfig).toHaveBeenCalledTimes(2);
    expect([...next.disabledConfigs.keys()]).toEqual(["automation.off", "script.off"]);
    expect([...next.disabledStored.values()]).toEqual([files["automation:2"], files["script:off"]]);
  });

  it("reads a file again once it may have changed, and builds on nothing older", async () => {
    const { snapshots, loadStoredConfig, disabledFiles } = setupDisabled();
    snapshots.onModuleInit();
    const first = await snapshots.get();

    disabledFiles.forget({ kind: "script" });
    const next = await snapshots.get();

    expect(next).not.toBe(first);
    expect(loadStoredConfig.mock.calls.map(([ref]) => `${ref.kind}:${ref.key}`)).toEqual([
      "automation:2",
      "script:off",
      "script:off",
    ]);
  });

  // Fund 116: a disabled flow from a package was missing everywhere without a word
  it("names the disabled ones no file HA hands out has, for who lists users", async () => {
    const pack = { entity_id: "automation.pack", platform: "automation", unique_id: "9" };
    const { snapshots } = setupDisabled({
      more: [{ ...pack, disabled_by: "user" } as HaEntityRegistryEntry],
    });
    const snapshot = await snapshots.get();

    expect(snapshot.disabledUnread).toEqual(["automation.pack"]);
    expect(snapshot.disabledConfigs.has("automation.pack")).toBe(false);
  });

  // Fund 2 of the counter-review of Session 154: a read that failed was named "in no file" too
  it("tells a disabled one HA did not hand out apart from one in no file", async () => {
    const pack = { entity_id: "automation.pack", platform: "automation", unique_id: "9" };
    const { snapshots, loadStoredConfig } = setupDisabled({
      more: [{ ...pack, disabled_by: "user" } as HaEntityRegistryEntry],
    });
    const read = loadStoredConfig.getMockImplementation();
    if (!read) throw new Error("The stand-in reads the files");
    loadStoredConfig.mockImplementation((ref) =>
      ref.key === "2" ? Promise.reject(new Error("timeout")) : read(ref),
    );
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const snapshot = await snapshots.get();
    warn.mockRestore();

    expect(snapshot.disabledFailed).toEqual(["automation.off"]);
    expect(snapshot.disabledUnread).toEqual(["automation.pack"]);
    expect(unreadFlowsOf({ snapshot, failedHelpers: [] })).toEqual([
      { entityId: "automation.pack", name: "automation.pack" },
      { entityId: "automation.off", name: "automation.off", isFailed: true },
    ]);
  });

  it("leaves out a flow HA cannot hand out that is not disabled", async () => {
    const snapshot = await setupDisabled().snapshots.get();

    expect(snapshot.configs.has("automation.lost")).toBe(false);
    expect(snapshot.disabledConfigs.has("automation.lost")).toBe(false);
  });
});
