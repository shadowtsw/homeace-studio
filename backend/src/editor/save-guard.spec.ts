import { ConflictException } from "@nestjs/common";

import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { EditorService } from "./editor.service";
import { OWN_SAVE_WINDOW_MS } from "./own-saves";
import type { EditorRepository } from "./repositories/editor.repository";
import type { VersionsService } from "src/versions/versions.service";

const noVersions = { recordSaved: () => Promise.resolve() } as unknown as VersionsService;
const KEY = "1718034411822";
const ENTITY = "automation.licht";
const version = (note: string) => ({ id: KEY, alias: "Licht", description: note, triggers: [] });
const V1 = version("v1");
const V2 = version("v2");
const V3 = version("v3");
const V4 = version("v4");

/**
 * HA's running config is whatever the test puts into `ha.shown`; saving writes into `ha.saved`
 * and into the file (`ha.file`, through `ha.rewrite`, as HA writes it in its own spelling).
 */
function setup() {
  const ha = {
    shown: V1 as Record<string, unknown>,
    saved: [] as unknown[],
    file: null as Record<string, unknown> | null,
    rewrite: (config: Record<string, unknown>) => config,
  };
  const loadStoredConfig = jest.fn(() => Promise.resolve(ha.file ?? ha.shown));
  const repository = {
    loadConfig: jest.fn(() => Promise.resolve(ha.shown)),
    loadStorageKey: jest.fn().mockResolvedValue(KEY),
    loadStoredConfig,
    saveConfig: jest.fn(({ config }: { config: Record<string, unknown> }) => {
      ha.saved.push(config);
      ha.file = ha.rewrite(config);
      return Promise.resolve();
    }),
    loadStates: jest.fn().mockResolvedValue([]),
    loadRegistryEntries: jest.fn().mockResolvedValue({}),
    loadDevices: jest.fn().mockResolvedValue([]),
    loadEntityRegistry: jest.fn().mockResolvedValue([]),
  } as unknown as EditorRepository;
  return { service: new EditorService(repository, noVersions), ha, loadStoredConfig };
}

const refused = { response: { message: "FLOW_CHANGED_IN_HA", params: { entityId: ENTITY } } };

describe("EditorService save guard (FLOW_CHANGED_IN_HA)", () => {
  it("saves when HA still has the config the edits started from, key order aside", async () => {
    const { service, ha } = setup();
    const base = { triggers: [], description: "v1", alias: "Licht", id: KEY };

    await service.saveFlow({ entityId: ENTITY, config: V2, base, now: 0 });

    expect(ha.saved).toEqual([V2]);
  });

  it("refuses when someone else changed the flow meanwhile, and writes nothing", async () => {
    const { service, ha } = setup();
    ha.shown = version("changed in HA's editor");

    await expect(
      service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 }),
    ).rejects.toMatchObject(refused);
    await expect(
      service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(ha.saved).toEqual([]);
  });

  it("saving again with HA's newer config as base overwrites it on purpose", async () => {
    const { service, ha } = setup();
    ha.shown = version("changed in HA's editor");

    await service.saveFlow({ entityId: ENTITY, config: V2, base: ha.shown, now: 0 });

    expect(ha.saved).toEqual([V2]);
  });

  it("without a base it overwrites as before (an open tab from before the update)", async () => {
    const { service, ha } = setup();
    ha.shown = version("changed in HA's editor");

    await service.saveFlow({ entityId: ENTITY, config: V2, now: 0 });

    expect(ha.saved).toEqual([V2]);
  });

  it("two quick saves: HA still showing the config before the first is no change by others", async () => {
    const { service, ha } = setup();

    await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
    // HA has not loaded v2 yet
    await service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: 1000 });

    expect(ha.saved).toEqual([V2, V3]);
  });

  it("three quick saves: HA showing the first of them (the second not loaded yet) is fine too", async () => {
    const { service, ha } = setup();

    await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
    await service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: 1000 });
    ha.shown = V2;
    await service.saveFlow({ entityId: ENTITY, config: V4, base: V3, now: 2000 });

    expect(ha.saved).toEqual([V2, V3, V4]);
  });

  it("a change by someone else in the middle of a chain is still refused", async () => {
    const { service, ha } = setup();

    await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
    ha.shown = version("changed in HA's editor");

    await expect(
      service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: 1000 }),
    ).rejects.toMatchObject(refused);
  });

  it("an editor that did not start from HomeAce's last save gets no allowance", async () => {
    const { service } = setup();

    await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
    // HA still shows v1; an editor that started from v3 (HomeAce never saved it) is refused
    await expect(
      service.saveFlow({ entityId: ENTITY, config: V4, base: V3, now: 1000 }),
    ).rejects.toMatchObject(refused);
  });

  it("the allowance ends after the window: HA still on the old config then is a real change", async () => {
    const { service } = setup();

    await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });

    await expect(
      service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: OWN_SAVE_WINDOW_MS + 1 }),
    ).rejects.toMatchObject(refused);
  });

  describe("HA set back to the config before the save, within the window (0.17.0, Session 27)", () => {
    afterEach(() => jest.restoreAllMocks());

    it("is refused once the editor has read the saved config from HA", async () => {
      const { service, ha } = setup();
      jest.spyOn(Date, "now").mockReturnValue(500);

      await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
      ha.shown = V2;
      await service.getFlow(ENTITY);
      // Someone puts v1 back in HA's editor
      ha.shown = V1;

      await expect(
        service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: 1000 }),
      ).rejects.toMatchObject(refused);
      expect(ha.saved).toEqual([V2]);
    });

    it("is refused once a later save found the saved config in HA", async () => {
      const { service, ha } = setup();

      await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
      ha.shown = V2;
      await service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: 1000 });
      // Someone puts v1 back, HA has not loaded v3 yet
      ha.shown = V1;

      await expect(
        service.saveFlow({ entityId: ENTITY, config: V4, base: V3, now: 2000 }),
      ).rejects.toMatchObject(refused);
    });

    it("is refused when set back to an earlier save of HomeAce's, too (probe 55 C1)", async () => {
      const { service, ha } = setup();
      jest.spyOn(Date, "now").mockReturnValue(1500);

      await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });
      ha.shown = V2;
      await service.saveFlow({ entityId: ENTITY, config: V3, base: V2, now: 1000 });
      ha.shown = V3;
      await service.getFlow(ENTITY);
      // Someone puts v2 back, HomeAce's own save from before
      ha.shown = V2;

      await expect(
        service.saveFlow({ entityId: ENTITY, config: V4, base: V3, now: 2000 }),
      ).rejects.toMatchObject(refused);
    });
  });
});

describe("EditorService save guard: HA already holds what is sent (Session 146, list point 1)", () => {
  it("saves again after a save that reached HA while its answer was lost", async () => {
    const { service, ha } = setup();
    const repository = (service as unknown as { editor: { saveConfig: jest.Mock } }).editor;
    // HA writes and loads the flow, then drops away before it answers
    repository.saveConfig.mockImplementationOnce(({ config }: { config: typeof V2 }) => {
      ha.saved.push(config);
      ha.shown = config;
      return Promise.reject(new HaUnreachableError("Home Assistant disconnected"));
    });

    await expect(
      service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 }),
    ).rejects.toBeInstanceOf(HaUnreachableError);
    // The editor still starts from v1: "save again" must not be answered "changed in HA"
    await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 1000 });

    expect(ha.saved).toEqual([V2, V2]);
  });

  it("the id the server sets does not count: the editor may send the flow without it", async () => {
    const { service, ha } = setup();
    ha.shown = V2;
    const withoutId = { alias: V2.alias, description: V2.description, triggers: V2.triggers };

    await service.saveFlow({ entityId: ENTITY, config: withoutId, base: V1, now: 0 });

    expect(ha.saved).toEqual([V2]);
  });

  it("still refuses when HA holds something else than what is sent", async () => {
    const { service, ha } = setup();
    ha.shown = version("changed in HA's editor");

    await expect(
      service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 }),
    ).rejects.toMatchObject(refused);
    expect(ha.saved).toEqual([]);
  });
});

describe("EditorService save guard: HA writes the flow in its own spelling (0.17.0, Session 27)", () => {
  /** HA's rewrite of a flow in the old spelling: today's keys, the rest stays. */
  const todaysKeys = ({ trigger, condition, action, ...rest }: Record<string, unknown>) => ({
    ...rest,
    triggers: trigger,
    conditions: condition,
    actions: action,
  });
  const old = (note: string) => ({
    id: KEY,
    alias: "Licht",
    description: note,
    trigger: [{ platform: "time", at: "07:00:00" }],
    condition: [],
    action: [],
  });

  it("answers what HA wrote, so the next save after HA reloaded is no change by others", async () => {
    const { service, ha } = setup();
    ha.shown = old("v1");
    ha.rewrite = todaysKeys;

    const saved = await service.saveFlow({
      entityId: ENTITY,
      config: old("v2"),
      base: old("v1"),
      now: 0,
    });
    expect(saved.config).toEqual(todaysKeys(old("v2")));

    // HA reloaded the flow; the editor goes on from the answer
    ha.shown = todaysKeys(old("v2"));
    await service.saveFlow({
      entityId: ENTITY,
      config: { ...saved.config, description: "v3" },
      base: saved.config,
      now: 1000,
    });

    expect(ha.saved).toHaveLength(2);
  });

  it("a quick second save while HA still runs the old spelling is fine too", async () => {
    const { service, ha } = setup();
    ha.shown = old("v1");
    ha.rewrite = todaysKeys;

    const saved = await service.saveFlow({
      entityId: ENTITY,
      config: old("v2"),
      base: old("v1"),
      now: 0,
    });
    await service.saveFlow({
      entityId: ENTITY,
      config: { ...saved.config, description: "v3" },
      base: saved.config,
      now: 500,
    });

    expect(ha.saved).toHaveLength(2);
  });

  it("reading back what HA wrote failing keeps the save: it answers what was sent", async () => {
    const { service, ha, loadStoredConfig } = setup();
    loadStoredConfig
      .mockResolvedValueOnce(V1)
      .mockRejectedValueOnce(new Error("HA did not answer"));

    const saved = await service.saveFlow({ entityId: ENTITY, config: V2, base: V1, now: 0 });

    expect(ha.saved).toEqual([V2]);
    expect(saved.config).toEqual(V2);
  });
});
