import type { EditorService } from "../../editor/editor.service";
import type { EditorRepository } from "../../editor/repositories/editor.repository";
import type { HaConnectionService } from "../../ha/ha-connection.service";
import { HaTimeoutError } from "../../ha/ha-timeout.error";
import { HaUnreachableError } from "../../ha/ha-unreachable.error";
import type { HelperRepository } from "../../helpers/repositories/helper.repository";
import type { SceneRepository } from "../../scenes/repositories/scene.repository";
import { MemoryVersionsRepository } from "../../versions/repositories/memory-versions.repository";
import type { VersionTargetRepository } from "../../versions/repositories/version-target.repository";
import { VersionRestoreGuard } from "../../versions/restore-guard";
import type { VersionRef } from "../../versions/versions.model";
import { VersionsService } from "../../versions/versions.service";
import { NameInFileService } from "./name-in-file.service";

type Stored = Record<string, unknown>;

const T0 = Date.UTC(2026, 11, 22, 12, 0);
const MINUTE = 60_000;
const SCRIPT: VersionRef = { kind: "script", key: "flur", entityId: "script.flur" };
const SCENE: VersionRef = { kind: "scene", key: "1700", entityId: "scene.abend" };

/**
 * The real version history over HA's files held in memory: a save by the name service lands in
 * `files`, where the versions read it back, the way HA's config API does.
 */
function setUp() {
  const clock = { now: T0 };
  const files = new Map<string, Stored>([
    [SCRIPT.key, { alias: "Flur aus", sequence: [{ delay: 1 }] }],
    [SCENE.key, { id: "1700", name: "Abend", entities: {} }],
  ]);
  const refs = [SCRIPT, SCENE];
  const target = {
    resolveRef: (entityId: string) =>
      Promise.resolve(refs.find((ref) => ref.entityId === entityId) ?? null),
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
  const names = new NameInFileService(
    {
      requireStoredFlow: () =>
        Promise.resolve({ kind: "script", key: SCRIPT.key, stored: files.get(SCRIPT.key) }),
    } as unknown as EditorService,
    {
      saveConfig: ({ key, config }: { key: string; config: Stored }) => {
        files.set(key, config);
        return Promise.resolve();
      },
    } as unknown as EditorRepository,
    {
      findStorageId: () => Promise.resolve(SCENE.key),
      loadConfig: () => Promise.resolve(files.get(SCENE.key)),
      saveConfig: ({ id, config }: { id: string; config: Stored }) => {
        files.set(id, config);
        return Promise.resolve();
      },
    } as unknown as SceneRepository,
    {} as unknown as HelperRepository,
    versions,
  );

  /** The user changes the entry in HomeAce and saves: the version stays open for ten minutes. */
  const saveInHomeAce = async (ref: VersionRef, change: Stored): Promise<void> => {
    files.set(ref.key, { ...files.get(ref.key), ...change });
    await versions.recordSaved({ entityId: ref.entityId });
  };

  return { clock, versions, names, saveInHomeAce, files, store, target };
}

describe("NameInFileService: the version before is the way back (0.17.3, Session 151 Fund 1)", () => {
  it("keeps the state before aligning as a version of its own, also right after a save", async () => {
    const { clock, versions, names, saveInHomeAce } = setUp();
    await versions.list(SCRIPT.entityId);
    await saveInHomeAce(SCRIPT, { sequence: [{ delay: 5 }] });

    clock.now = T0 + 5 * MINUTE;
    const entry = { entityId: SCRIPT.entityId, kind: "script", ownName: "Eingang aus" } as const;
    expect(await names.align({ entry, alias: "Flur aus" })).toBe("written");

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.map((version) => version.config)).toEqual([
      { alias: "Flur aus", sequence: [{ delay: 1 }] },
      { alias: "Flur aus", sequence: [{ delay: 5 }] },
      { alias: "Eingang aus", sequence: [{ delay: 5 }] },
    ]);
  });

  it("keeps the state before a rename the same way", async () => {
    const { clock, versions, names, saveInHomeAce } = setUp();
    await versions.list(SCRIPT.entityId);
    await saveInHomeAce(SCRIPT, { sequence: [{ delay: 5 }] });

    clock.now = T0 + 5 * MINUTE;
    const entry = { entityId: SCRIPT.entityId, kind: "script" } as const;
    expect(await names.write({ entry, name: "Eingang aus" })).toBe("written");

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.at(-2)?.config).toEqual({ alias: "Flur aus", sequence: [{ delay: 5 }] });
    expect(view.versions.at(-1)?.config).toMatchObject({ alias: "Eingang aus" });
  });

  it("keeps the state of a scene before its name is written", async () => {
    const { clock, versions, names, saveInHomeAce } = setUp();
    await versions.list(SCENE.entityId);
    await saveInHomeAce(SCENE, { entities: { "light.flur": "on" } });

    clock.now = T0 + 5 * MINUTE;
    const entry = { entityId: SCENE.entityId, kind: "scene", ownName: "Kino" } as const;
    expect(await names.align({ entry, alias: "Abend" })).toBe("written");

    const view = await versions.list(SCENE.entityId);
    expect(view.versions.at(-2)?.config).toEqual({
      id: "1700",
      name: "Abend",
      entities: { "light.flur": "on" },
    });
    expect(view.versions.at(-1)?.config).toMatchObject({ name: "Kino" });
  });

  it("adds no empty version when nothing was saved since the last one", async () => {
    const { clock, versions, names } = setUp();
    await versions.list(SCRIPT.entityId);

    clock.now = T0 + 30 * MINUTE;
    const entry = { entityId: SCRIPT.entityId, kind: "script", ownName: "Eingang aus" } as const;
    await names.align({ entry, alias: "Flur aus" });

    const view = await versions.list(SCRIPT.entityId);
    expect(view.versions.map((version) => version.config.alias)).toEqual([
      "Flur aus",
      "Eingang aus",
    ]);
  });
});

describe("no name is aligned without the version before (Session 152, question 4)", () => {
  const script = { entityId: SCRIPT.entityId, kind: "script", ownName: "Eingang aus" } as const;
  const scene = { entityId: SCENE.entityId, kind: "scene", ownName: "Kino" } as const;

  /** The version store cannot be written any more (disk full, a broken file). */
  function breakStore(store: MemoryVersionsRepository): void {
    jest.spyOn(store, "update").mockRejectedValue(new Error("ENOSPC: no space left on device"));
  }

  it("writes nothing into a script's file when the version store cannot be written", async () => {
    const { names, files, store } = setUp();
    breakStore(store);

    expect(await names.align({ entry: script, alias: "Flur aus" })).toBe("noVersion");

    expect(files.get(SCRIPT.key)).toEqual({ alias: "Flur aus", sequence: [{ delay: 1 }] });
  });

  it("writes nothing into a scene's file when the state before cannot be read for the version", async () => {
    const { names, files, target } = setUp();
    jest.spyOn(target, "loadStoredConfig").mockRejectedValue(new Error("not the answer expected"));

    expect(await names.align({ entry: scene, alias: "Abend" })).toBe("noVersion");

    expect(files.get(SCENE.key)).toEqual({ id: "1700", name: "Abend", entities: {} });
  });

  it("writes nothing when the open version cannot be closed", async () => {
    const { names, files, versions, saveInHomeAce } = setUp();
    await versions.list(SCRIPT.entityId);
    await saveInHomeAce(SCRIPT, { sequence: [{ delay: 5 }] });
    jest.spyOn(versions, "closeOpen").mockRejectedValue(new Error("no space left on device"));

    expect(await names.align({ entry: script, alias: "Flur aus" })).toBe("noVersion");

    expect(files.get(SCRIPT.key)).toMatchObject({ alias: "Flur aus" });
  });

  // Session 158, Fund 5: HA dropping away between reading the file and keeping the version
  it.each([
    ["away", new HaUnreachableError("Home Assistant is not connected")],
    ["too slow", new HaTimeoutError("the stored config")],
  ])("Home Assistant %s is passed on, not called a version that failed", async (_, gone) => {
    const { names, files, target } = setUp();
    jest.spyOn(target, "loadStoredConfig").mockRejectedValue(gone);

    await expect(names.align({ entry: script, alias: "Flur aus" })).rejects.toBe(gone);

    expect(files.get(SCRIPT.key)).toEqual({ alias: "Flur aus", sequence: [{ delay: 1 }] });
  });

  it("Home Assistant away while the open version is closed is passed on as well", async () => {
    const { names, files, versions } = setUp();
    const gone = new HaUnreachableError("Home Assistant is not connected");
    jest.spyOn(versions, "closeOpen").mockRejectedValue(gone);

    await expect(names.align({ entry: scene, alias: "Abend" })).rejects.toBe(gone);

    expect(files.get(SCENE.key)).toEqual({ id: "1700", name: "Abend", entities: {} });
  });

  it("a rename does not stop there: its own write says that Home Assistant is away", async () => {
    const { names, files, target } = setUp();
    const gone = new HaUnreachableError("Home Assistant is not connected");
    jest.spyOn(target, "loadStoredConfig").mockRejectedValue(gone);

    const entry = { entityId: SCRIPT.entityId, kind: "script" } as const;
    expect(await names.write({ entry, name: "Eingang aus" })).toBe("written");

    expect(files.get(SCRIPT.key)).toMatchObject({ alias: "Eingang aus" });
  });

  it("still writes a rename: there the user typed the name just now", async () => {
    const { names, files, store } = setUp();
    breakStore(store);

    const entry = { entityId: SCRIPT.entityId, kind: "script" } as const;
    expect(await names.write({ entry, name: "Eingang aus" })).toBe("written");

    expect(files.get(SCRIPT.key)).toMatchObject({ alias: "Eingang aus" });
  });

  it("aligns as before while the version store works", async () => {
    const { names, files } = setUp();

    expect(await names.align({ entry: script, alias: "Flur aus" })).toBe("written");

    expect(files.get(SCRIPT.key)).toMatchObject({ alias: "Eingang aus" });
  });
});
