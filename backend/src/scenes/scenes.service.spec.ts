import { BadRequestException, ConflictException, Logger } from "@nestjs/common";

import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaSceneRepository } from "./repositories/ha-scene.repository";
import type { SceneValue, SceneView } from "./scene.model";
import { ScenesService } from "./scenes.service";
import type { VersionsService } from "src/versions/versions.service";
import type { CategoriesService } from "src/categories/categories.service";
import type { OverlayRepository } from "src/overlay/repositories/overlay.repository";

/** Versions are not under test here; saving must work without them. */
const noVersions = {
  recordSaved: () => Promise.resolve(),
  recordRename: () => Promise.resolve(),
  prepareDelete: () =>
    Promise.resolve({ kind: "automation", key: "17", entityId: "automation.alt" }),
  markDeleted: () => Promise.resolve(),
} as unknown as VersionsService;

/** Scenes in the demo home, through the real repository and the fake HA. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const cleaned: string[] = [];
  const categories = {
    cleanUp: ({ categoryId }: { categoryId: string }) => {
      cleaned.push(categoryId);
      return Promise.resolve();
    },
  } as unknown as CategoriesService;
  const overlayUpdates: unknown[] = [];
  const overlay = {
    update: (change: unknown) => {
      overlayUpdates.push(change);
      return Promise.resolve();
    },
  } as unknown as OverlayRepository;
  const service = new ScenesService(
    new HaSceneRepository(ha, new DemoHaRestService(fake)),
    noVersions,
    categories,
    overlay,
  );
  const stateOf = async (entityId: string) =>
    (await service.candidate(entityId)).current?.state ?? null;

  return { service, fake, stateOf, overlayUpdates };
}

describe("ScenesService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("reads what the scene sets and what the devices do now", async () => {
    const { service } = setup();

    const view = await service.get("scene.cozy_evening");
    const lamp = view.devices.find((item) => item.entityId === "light.living_room_floor_lamp");

    expect(view.isEditable).toBe(true);
    expect(lamp).toMatchObject({
      name: "Floor lamp",
      domain: "light",
      values: { state: "on", brightness: 64, color_temp_kelvin: 2700 },
      current: { state: "off" },
    });
    expect(lamp?.current?.attributes.supported_color_modes).toEqual(["color_temp", "hs"]);
  });

  it("reads a plain state from scenes.yaml as { state }", async () => {
    const { service } = setup();

    const view = await service.get("scene.nobody_home");

    expect(view.devices.find((item) => item.entityId === "switch.wallbox")?.values).toEqual({
      state: "off",
    });
  });

  it("saves without switching anything and keeps the rest of the config", async () => {
    const { service, stateOf } = setup();
    const before = await stateOf("light.living_room_floor_lamp");

    const view = await service.save({
      entityId: "scene.cozy_evening",
      entities: {
        "light.living_room_floor_lamp": { state: "on", brightness: 25, color_temp_kelvin: 2700 },
        "switch.wallbox": { state: "off" },
      },
    });

    expect(await stateOf("light.living_room_floor_lamp")).toBe(before);
    expect(view.devices.map((item) => [item.entityId, item.values?.brightness ?? null])).toEqual([
      ["light.living_room_floor_lamp", 25],
      ["switch.wallbox", null],
    ]);
  });

  it("keeps HA's metadata and marks new devices as single entities", async () => {
    const { service, fake } = setup();

    await service.save({
      entityId: "scene.cozy_evening",
      entities: {
        "light.living_room_floor_lamp": { state: "on" },
        "switch.wallbox": { state: "off" },
      },
    });
    const config = fake.restGet("config/scene/config/1723912301777") as Record<string, unknown>;

    expect(config).toMatchObject({
      id: "1723912301777",
      name: "Cozy evening",
      metadata: {
        "light.living_room_floor_lamp": { entity_only: true },
        "switch.wallbox": { entity_only: true },
      },
    });
    expect(Object.keys(config.metadata as object)).not.toContain("light.living_room");
  });

  it("leaves devices HA shows under their device without metadata", async () => {
    const { service, fake } = setup();
    const path = "config/scene/config/1723912301777";
    const stored = fake.restGet(path) as Record<string, unknown>;
    // HA's own editor writes no metadata for entities it groups under their device
    fake.restPost({
      path,
      body: {
        ...stored,
        metadata: { "light.living_room_floor_lamp": { entity_only: true } },
      },
    });

    await service.save({
      entityId: "scene.cozy_evening",
      entities: {
        "light.living_room": { state: "on" },
        "light.living_room_floor_lamp": { state: "on" },
        "switch.wallbox": { state: "off" },
      },
    });
    const config = fake.restGet(path) as Record<string, unknown>;

    expect(config.metadata).toEqual({
      "light.living_room_floor_lamp": { entity_only: true },
      "switch.wallbox": { entity_only: true },
    });
  });

  it("tells the unit Home Assistant shows temperatures in", async () => {
    const { service, fake } = setup();

    expect((await service.get("scene.cozy_evening")).temperatureUnit).toBe("°C");

    fake.temperatureUnit = "°F";
    expect((await service.get("scene.cozy_evening")).temperatureUnit).toBe("°F");
  });

  it("previews on the devices and brings them back afterwards", async () => {
    const { service, stateOf } = setup();

    await service.preview({
      sceneId: "scene.cozy_evening",
      entities: {
        "light.living_room": { state: "off" },
        "light.living_room_floor_lamp": { state: "on", brightness: 64 },
      },
    });
    expect(await stateOf("light.living_room")).toBe("off");
    expect(await stateOf("light.living_room_floor_lamp")).toBe("on");

    await service.restore({ sceneId: "scene.cozy_evening" });
    expect(await stateOf("light.living_room")).toBe("on");
    expect(await stateOf("light.living_room_floor_lamp")).toBe("off");
  });

  it("keeps the first state of a device through live edits during the preview", async () => {
    const { service, stateOf } = setup();

    await service.preview({
      sceneId: "scene.cozy_evening",
      entities: { "light.living_room": { state: "off" } },
    });
    await service.preview({
      sceneId: "scene.cozy_evening",
      entities: { "light.living_room": { state: "on" } },
    });
    await service.preview({
      sceneId: "scene.cozy_evening",
      entities: { "light.living_room": { state: "off" } },
    });
    await service.restore({ sceneId: "scene.cozy_evening" });

    expect(await stateOf("light.living_room")).toBe("on");
  });

  it("brings back only the device that was tried", async () => {
    const { service, stateOf } = setup();

    await service.preview({
      sceneId: "scene.cozy_evening",
      entities: {
        "light.living_room": { state: "off" },
        "light.living_room_floor_lamp": { state: "on" },
      },
    });
    await service.restore({
      sceneId: "scene.cozy_evening",
      deviceIds: ["light.living_room_floor_lamp"],
    });

    expect(await stateOf("light.living_room_floor_lamp")).toBe("off");
    expect(await stateOf("light.living_room")).toBe("off");
  });

  it("deletes a scene from scenes.yaml, with its extras", async () => {
    const { service, fake, overlayUpdates } = setup();

    await service.delete("scene.cozy_evening");

    expect(fake.restGet("config/scene/config/1723912301777")).toBeNull();
    await expect(service.get("scene.cozy_evening")).resolves.toMatchObject({ isEditable: false });
    expect(overlayUpdates).toHaveLength(1);
    await expect(service.delete("scene.unknown")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("deletes no scene when no backup for the trash could be kept", async () => {
    const fake = new FakeHa(createDemoHome());
    const failing = {
      ...noVersions,
      prepareDelete: () => Promise.reject(new Error("TRASH_NOT_KEPT")),
    } as unknown as VersionsService;
    const service = new ScenesService(
      new HaSceneRepository(new DemoHaConnectionService(fake), new DemoHaRestService(fake)),
      failing,
      { cleanUp: () => Promise.resolve() } as unknown as CategoriesService,
      { update: () => Promise.resolve() } as unknown as OverlayRepository,
    );

    await expect(service.delete("scene.cozy_evening")).rejects.toThrow("TRASH_NOT_KEPT");
    await expect(service.get("scene.cozy_evening")).resolves.toMatchObject({ isEditable: true });
  });

  it("refuses to save a scene that is not in scenes.yaml", async () => {
    const { service } = setup();

    await expect(service.get("scene.unknown")).resolves.toEqual({
      entityId: "scene.unknown",
      isEditable: false,
      devices: [],
      temperatureUnit: "°C",
    });
    await expect(service.save({ entityId: "scene.unknown", entities: {} })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("offers a new device with its current state as the starting values", async () => {
    const { service } = setup();

    await expect(service.candidate("climate.bathroom")).resolves.toMatchObject({
      domain: "climate",
      values: { state: "heat", temperature: 22 },
    });
  });
});

describe("ScenesService: saving never overwrites a scene changed in HA meanwhile (0.17.0)", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  const SCENE = "scene.cozy_evening";
  /** What the editor shows as HA's: every device with its values. */
  const valuesOf = (view: SceneView): Record<string, SceneValue> =>
    Object.fromEntries(view.devices.map((item) => [item.entityId, item.values ?? {}]));
  const dimmed = (brightness: number): Record<string, SceneValue> => ({
    "light.living_room_floor_lamp": { state: "on", brightness, color_temp_kelvin: 2700 },
  });

  it("saves when HA still has what the edits started from, whatever the order of keys", async () => {
    const { service } = setup();
    const base = valuesOf(await service.get(SCENE));
    const reordered = Object.fromEntries(
      Object.entries(base).map(([id, value]) => [
        id,
        Object.fromEntries(Object.entries(value).reverse()),
      ]),
    );

    const view = await service.save({ entityId: SCENE, entities: dimmed(30), base: reordered });

    expect(valuesOf(view)).toEqual(dimmed(30));
  });

  it("refuses with FLOW_CHANGED_IN_HA and writes nothing when HA has other values", async () => {
    const { service } = setup();
    const base = valuesOf(await service.get(SCENE));
    // Someone else (HA's editor, another tab) changes the scene meanwhile
    await service.save({ entityId: SCENE, entities: dimmed(10) });

    const saving = service.save({ entityId: SCENE, entities: dimmed(90), base });

    await expect(saving).rejects.toBeInstanceOf(ConflictException);
    await expect(saving).rejects.toMatchObject({
      response: { message: "FLOW_CHANGED_IN_HA", params: { entityId: SCENE } },
    });
    expect(valuesOf(await service.get(SCENE))).toEqual(dimmed(10));
  });

  // Session 146, list point 1: the first save reached HA, only its answer was lost
  it("saves again when HA already holds exactly what is sent, with the old base", async () => {
    const { service } = setup();
    const base = valuesOf(await service.get(SCENE));
    await service.save({ entityId: SCENE, entities: dimmed(90) });

    const view = await service.save({ entityId: SCENE, entities: dimmed(90), base });

    expect(valuesOf(view)).toEqual(dimmed(90));
  });

  it("saves over HA's newer values on purpose: the base is what the footer showed", async () => {
    const { service } = setup();
    await service.save({ entityId: SCENE, entities: dimmed(10) });
    const shown = valuesOf(await service.get(SCENE));

    const view = await service.save({ entityId: SCENE, entities: dimmed(90), base: shown });

    expect(valuesOf(view)).toEqual(dimmed(90));
  });

  it("overwrites as before without a base", async () => {
    const { service } = setup();
    await service.save({ entityId: SCENE, entities: dimmed(10) });

    const view = await service.save({ entityId: SCENE, entities: dimmed(90) });

    expect(valuesOf(view)).toEqual(dimmed(90));
  });
});

describe("ScenesService: what a save or preview sends is checked first (BE-17)", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  const SCENE = "scene.cozy_evening";
  const valuesOf = (view: SceneView): Record<string, SceneValue> =>
    Object.fromEntries(view.devices.map((item) => [item.entityId, item.values ?? {}]));
  const TOO_MANY = Object.fromEntries(
    Array.from({ length: 201 }, (_, index) => [`light.l${index}`, { state: "on" }]),
  );

  it("saves every scene of the demo home unchanged, as the editor loaded it", async () => {
    const { service } = setup();

    for (const entityId of ["scene.cozy_evening", "scene.nobody_home", "scene.terrace_barbecue"]) {
      const loaded = valuesOf(await service.get(entityId));
      const view = await service.save({ entityId, entities: loaded, base: loaded });
      expect(valuesOf(view)).toEqual(loaded);
    }
  });

  it("writes nothing when the save has too many devices or a key HA could not have", async () => {
    const { service } = setup();
    const before = valuesOf(await service.get(SCENE));

    await expect(service.save({ entityId: SCENE, entities: TOO_MANY })).rejects.toMatchObject({
      response: { message: "SCENE_TOO_MANY_DEVICES", params: { max: 200 } },
    });
    await expect(
      service.save({ entityId: SCENE, entities: { "light.x": { state: "on" } }, base: { x: {} } }),
    ).rejects.toMatchObject({ response: { message: "SCENE_VALUES_INVALID" } });
    expect(valuesOf(await service.get(SCENE))).toEqual(before);
  });

  it("saves a scene HA has with more devices smaller, and refuses saving it as big", async () => {
    const { service, fake } = setup();
    const path = "config/scene/config/1723912301777";
    const stored = fake.restGet(path) as Record<string, unknown>;
    const big = Object.fromEntries(
      Array.from({ length: 214 }, (_, index) => [`light.l${index}`, { state: "on" }]),
    );
    // Grown in HA's editor or scenes.yaml beyond what HomeAce saves
    fake.restPost({ path, body: { ...stored, entities: big } });
    const loaded = valuesOf(await service.get(SCENE));
    expect(Object.keys(loaded)).toHaveLength(214);

    await expect(
      service.save({ entityId: SCENE, entities: loaded, base: loaded }),
    ).rejects.toMatchObject({ response: { message: "SCENE_TOO_MANY_DEVICES" } });
    const smaller = Object.fromEntries(Object.entries(loaded).slice(0, 200));
    const view = await service.save({ entityId: SCENE, entities: smaller, base: loaded });

    expect(Object.keys(valuesOf(view))).toEqual(Object.keys(smaller));
  });

  it("switches nothing when the preview has a value HA could not take", async () => {
    const { service, stateOf } = setup();
    const before = await stateOf("light.living_room");

    const previewing = service.preview({
      sceneId: SCENE,
      entities: { "light.living_room": { state: "off" }, "light.Bad": { state: "on" } },
    });

    await expect(previewing).rejects.toMatchObject({
      response: { message: "SCENE_VALUES_INVALID" },
    });
    expect(await stateOf("light.living_room")).toBe(before);
  });
});
