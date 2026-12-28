import type { HaConnectionService } from "../ha/ha-connection.service";
import { MemoryVersionsRepository } from "../versions/repositories/memory-versions.repository";
import type { VersionTargetRepository } from "../versions/repositories/version-target.repository";
import { VersionRestoreGuard } from "../versions/restore-guard";
import type { VersionRef } from "../versions/versions.model";
import { VersionsService } from "../versions/versions.service";
import { saveRebuilt } from "./blueprint-rebuild";

type Stored = Record<string, unknown>;

const T0 = Date.UTC(2026, 11, 24, 12, 0);
const MINUTE = 60_000;
const FLOW: VersionRef = { kind: "automation", key: "1700", entityId: "automation.flur" };
const BEFORE: Stored = {
  id: "1700",
  alias: "Flur",
  description: "Licht",
  use_blueprint: { path: "homeace/licht.yaml", input: { delay: 5 } },
};
const MOVED: Stored = { ...BEFORE, use_blueprint: { path: "homeace/licht_v1.yaml", input: {} } };

/** The real version history over HA's file held in memory, with a clock of its own. */
function setUp() {
  const clock = { now: T0 };
  const file: { config: Stored } = { config: BEFORE };
  const target = {
    resolveRef: (entityId: string) => Promise.resolve(entityId === FLOW.entityId ? FLOW : null),
    listRefs: () => Promise.resolve([FLOW]),
    loadStoredConfig: () => Promise.resolve(file.config),
  } as unknown as VersionTargetRepository;
  const ha = { subscribe: () => undefined, onRestored: () => undefined };
  const versions = new VersionsService(
    new MemoryVersionsRepository(),
    target,
    () => clock.now,
    ha as unknown as HaConnectionService,
    new VersionRestoreGuard(),
    { notify: () => undefined },
  );
  const saves: Stored[] = [];
  /** HA's save: writes the file. */
  const write = ({ config }: { config: Stored }): Promise<void> => {
    saves.push(config);
    file.config = config;
    return Promise.resolve();
  };
  const editor = { saveConfig: jest.fn(write) };
  const move = () =>
    saveRebuilt({
      editor,
      versions,
      entityId: FLOW.entityId,
      kind: "automation",
      key: "1700",
      config: MOVED,
    });

  return { clock, file, versions, editor, saves, write, move };
}

const sources = async (versions: VersionsService) =>
  (await versions.list(FLOW.entityId)).versions.map((version) => [
    version.source,
    version.config.description,
  ]);

describe("moving onto a blueprint file under the grace of an own save (Session 218 Fund 2)", () => {
  it("a compare between the saves keeps no step as a change from outside", async () => {
    const { clock, versions, editor, saves, write, move } = setUp();
    await versions.list(FLOW.entityId);
    clock.now = T0 + 10 * MINUTE;
    // HA reloads after each save; a compare comes right after the nudged one (a slow HA)
    editor.saveConfig.mockImplementation(async (options) => {
      await write(options);
      if (saves.length === 2) await versions.compareAll("outside");
    });

    await move();
    await versions.recordSaved({ entityId: FLOW.entityId });

    expect(saves.map((config) => config.description)).toEqual(["Licht", "Licht ", "Licht"]);
    expect(await sources(versions)).toEqual([
      ["base", "Licht"],
      ["homeace", "Licht"],
    ]);
  });

  it("a step HA refuses ends the grace: a change by hand after it is a version of its own", async () => {
    const { clock, file, versions, editor, move } = setUp();
    await versions.list(FLOW.entityId);
    clock.now = T0 + 10 * MINUTE;
    editor.saveConfig.mockRejectedValueOnce(new Error("Message malformed"));

    await expect(move()).rejects.toThrow();
    clock.now += 5_000;
    file.config = { ...BEFORE, description: "Licht im Flur" };
    await versions.compareAll("outside");

    expect(await sources(versions)).toEqual([
      ["base", "Licht"],
      ["outside", "Licht im Flur"],
    ]);
  });
});
