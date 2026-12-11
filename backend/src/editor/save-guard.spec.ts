import { ConflictException } from "@nestjs/common";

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

/** HA's running config is whatever the test puts into `ha.shown`; saving writes into `ha.saved`. */
function setup() {
  const ha = { shown: V1 as Record<string, unknown>, saved: [] as unknown[] };
  const repository = {
    loadConfig: jest.fn(() => Promise.resolve(ha.shown)),
    loadStorageKey: jest.fn().mockResolvedValue(KEY),
    loadStoredConfig: jest.fn(() => Promise.resolve(ha.shown)),
    saveConfig: jest.fn(({ config }: { config: unknown }) => {
      ha.saved.push(config);
      return Promise.resolve();
    }),
    loadStates: jest.fn().mockResolvedValue([]),
    loadRegistryEntries: jest.fn().mockResolvedValue({}),
    loadDevices: jest.fn().mockResolvedValue([]),
    loadEntityRegistry: jest.fn().mockResolvedValue([]),
  } as unknown as EditorRepository;
  return { service: new EditorService(repository, noVersions), ha };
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
