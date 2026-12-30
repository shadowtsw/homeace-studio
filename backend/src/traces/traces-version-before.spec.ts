import type { EditorService } from "../editor/editor.service";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { MemoryVersionsRepository } from "../versions/repositories/memory-versions.repository";
import { HiddenTextsService } from "../hidden-texts/hidden-texts.service";
import type { VersionTargetRepository } from "../versions/repositories/version-target.repository";
import { VersionRestoreGuard } from "../versions/restore-guard";
import type { VersionRef } from "../versions/versions.model";
import { VersionsService } from "../versions/versions.service";
import { TracesService } from "./traces.service";

type Stored = Record<string, unknown>;

const T0 = Date.UTC(2026, 11, 22, 12, 0);
const MINUTE = 60_000;
const SCRIPT: VersionRef = { kind: "script", key: "flur", entityId: "script.flur" };

/** The real version history over HA's file held in memory, as in name-in-file-version.spec.ts. */
function setUp() {
  const clock = { now: T0 };
  const files = new Map<string, Stored>([
    [SCRIPT.key, { alias: "Flur", sequence: [{ delay: 1 }] }],
  ]);
  const target = {
    resolveRef: (entityId: string) => Promise.resolve(entityId === SCRIPT.entityId ? SCRIPT : null),
    listRefs: () => Promise.resolve([SCRIPT]),
    loadStoredConfig: (ref: VersionRef) => Promise.resolve(files.get(ref.key) ?? null),
  } as unknown as VersionTargetRepository;
  const ha = { subscribe: () => undefined, onRestored: () => undefined };
  const store = new MemoryVersionsRepository();
  const versions = new VersionsService(
    store,
    target,
    () => clock.now,
    ha as unknown as HaConnectionService,
    new VersionRestoreGuard(),
    { notify: () => undefined },
  );
  const editor = {
    loadStoredConfig: ({ key }: { key: string }) => Promise.resolve(files.get(key) ?? null),
    saveConfig: ({ key, config }: { key: string; config: Stored }) => {
      files.set(key, config);
      return Promise.resolve();
    },
  } as unknown as EditorRepository;
  const flows = {
    requireStoredFlow: () =>
      Promise.resolve({ kind: "script", key: SCRIPT.key, stored: files.get(SCRIPT.key) }),
  } as unknown as EditorService;
  const connection = ha as unknown as HaConnectionService;
  const hidden = new HiddenTextsService(connection);
  const traces = new TracesService(connection, editor, flows, versions, hidden);

  /** The user changes the flow in HomeAce and saves: the version stays open for ten minutes. */
  const saveInHomeAce = async (change: Stored): Promise<void> => {
    files.set(SCRIPT.key, { ...files.get(SCRIPT.key), ...change });
    await versions.recordSaved({ entityId: SCRIPT.entityId });
  };

  return { clock, versions, traces, saveInHomeAce, files, store, editor };
}

describe('"Die letzten 20 merken" keeps the state before as a version of its own (Session 152)', () => {
  it("also within ten minutes after a save in HomeAce: the save does not join the open version", async () => {
    const { clock, versions, traces, saveInHomeAce } = setUp();
    await versions.list(SCRIPT.entityId);
    await saveInHomeAce({ sequence: [{ delay: 5 }] });

    clock.now = T0 + 5 * MINUTE;
    await traces.keepRuns({ entityId: SCRIPT.entityId, count: 20 });

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.at(-2)?.config).toEqual({ alias: "Flur", sequence: [{ delay: 5 }] });
    expect(view.versions.at(-1)?.config).toMatchObject({ trace: { stored_traces: 20 } });
  });

  it("adds no empty version when nothing was saved since the last one", async () => {
    const { clock, versions, traces } = setUp();
    await versions.list(SCRIPT.entityId);

    clock.now = T0 + 30 * MINUTE;
    await traces.keepRuns({ entityId: SCRIPT.entityId, count: 20 });

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.map((version) => version.config.trace)).toEqual([
      undefined,
      { stored_traces: 20 },
    ]);
  });

  it("still keeps the runs when the version before fails: the user asked for it", async () => {
    const { traces, files, store } = setUp();
    jest.spyOn(store, "update").mockRejectedValue(new Error("no space left on device"));

    await traces.keepRuns({ entityId: SCRIPT.entityId, count: 20 });

    expect(files.get(SCRIPT.key)).toMatchObject({ trace: { stored_traces: 20 } });
  });

  // Session 217, probe 5-writers: HA refused the write (a number it would round), then someone
  // changed the flow by hand and HA reloaded. The version before must not hide that change.
  it("a write HA refuses hides no change from outside that follows", async () => {
    const { clock, versions, traces, files, editor } = setUp();
    await versions.list(SCRIPT.entityId);
    jest.spyOn(editor, "saveConfig").mockRejectedValue(new Error("NUMBER_NOT_EXACT"));

    clock.now = T0 + 10 * MINUTE;
    await expect(traces.keepRuns({ entityId: SCRIPT.entityId, count: 20 })).rejects.toThrow();
    clock.now += 5_000;
    files.set(SCRIPT.key, { alias: "Flur", sequence: [{ delay: 9 }] });
    await versions.compareAll("outside");

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.map((version) => [version.source, version.config.sequence])).toEqual([
      ["base", [{ delay: 1 }]],
      ["outside", [{ delay: 9 }]],
    ]);
  });

  it("a change from outside no compare has seen yet stays its own version beside the save", async () => {
    const { clock, versions, traces, saveInHomeAce, files } = setUp();
    await versions.list(SCRIPT.entityId);
    await saveInHomeAce({ sequence: [{ delay: 5 }] });
    // Changed in HA's editor a moment later, before the compare after its reload
    clock.now = T0 + MINUTE;
    files.set(SCRIPT.key, { alias: "Flur", sequence: [{ delay: 7 }] });

    await traces.keepRuns({ entityId: SCRIPT.entityId, count: 20 });

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.map((version) => [version.source, version.config.sequence])).toEqual([
      ["base", [{ delay: 1 }]],
      ["homeace", [{ delay: 5 }]],
      ["outside", [{ delay: 7 }]],
      ["homeace", [{ delay: 7 }]],
    ]);
  });
});
