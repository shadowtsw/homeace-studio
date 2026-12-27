import { createDemoHome, type DemoEntity } from "../demo/demo-home";
import { DemoHaConnectionService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { HaCommandError } from "../ha/ha-command.error";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaDevice, HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import type { FlowSetUp } from "../editor/flow-set-up";
import { flowSetUpStub } from "../editor/flow-set-up.stub";
import { EntitiesService } from "./entities.service";

/** Named like its device "Terrace light": no area of its own since HA 2026.11. */
const NO_OWN_NAME = "light.terrace";
/** Has a name of its own ("Solar power" on the device "Inverter"), a unit and a device class. */
const SOLAR = "sensor.solar_power";
const DOOR = "binary_sensor.front_door";
/** Only a state, no registry entry (YAML without unique_id). */
const STATE_ONLY = "sensor.yaml_only";

const EXTRA: DemoEntity[] = [
  { entityId: STATE_ONLY, name: "YAML only", state: "1", platform: "template", isStateOnly: true },
];

function setup() {
  const home = createDemoHome();
  home.entities.push(...EXTRA);
  const ha = new DemoHaConnectionService(new FakeHa(home));
  const overlay = new MemoryOverlayRepository({});

  return { ha, overlay, service: new EntitiesService(ha, overlay, flowSetUpStub()) };
}

const labelIds = (count: number) => Array.from({ length: count }, (_, index) => `label_${index}`);

/** A home with 61 more labels; the entities named carry the first `count` of them. */
function setupWithLabels(countOf: Record<string, number>) {
  const home = createDemoHome();
  home.entities.push(...EXTRA);
  home.labels.push(
    ...labelIds(61).map((label_id) => ({ label_id, name: label_id, icon: null, color: null })),
  );
  for (const entity of home.entities) {
    const count = countOf[entity.entityId];
    if (count !== undefined) entity.labels = labelIds(count);
  }
  const ha = new DemoHaConnectionService(new FakeHa(home));

  return { ha, service: new EntitiesService(ha, new MemoryOverlayRepository({}), flowSetUpStub()) };
}

async function registryEntry(ha: HaConnectionService, entityId: string) {
  return ha.call<HaEntityRegistryEntry>({
    type: HA_COMMAND.entityRegistryGet,
    payload: { entity_id: entityId },
  });
}

async function stateOf(ha: HaConnectionService, entityId: string): Promise<HaState | undefined> {
  const states = await ha.call<HaState[]>({ type: HA_COMMAND.getStates });
  return states.find((state) => state.entity_id === entityId);
}

describe("EntitiesService", () => {
  describe("properties", () => {
    it("shows the device, its area and whether the entity has a name of its own", async () => {
      const properties = await setup().service.properties(NO_OWN_NAME);

      expect(properties).toMatchObject({
        isInRegistry: true,
        hasOwnName: false,
        deviceName: "Terrace light",
        deviceAreaId: "terrace",
        areaId: null,
      });
      expect(properties.deviceEntityCount).toBeGreaterThanOrEqual(1);
    });

    it("offers HA's units and decimal places for a sensor, and 'Show as' for a door", async () => {
      const { service } = setup();

      expect((await service.properties(SOLAR)).display).toMatchObject({
        unit: "W",
        unitChoices: ["W", "kW"],
        canSetPrecision: true,
      });
      expect((await service.properties(DOOR)).display.deviceClassChoices).toContain("window");
    });

    it("has favorite and note only for an entity without a registry entry", async () => {
      const properties = await setup().service.properties(STATE_ONLY);

      expect(properties).toMatchObject({ isInRegistry: false, labelIds: [], isFavorite: false });
      expect(properties.display.unitChoices).toEqual([]);
    });

    it("refuses an entity HA does not have", async () => {
      await expect(setup().service.properties("light.nowhere")).rejects.toMatchObject({
        response: { message: "ENTITY_NOT_FOUND" },
      });
    });

    it("does not call an entity gone while HA is still starting", async () => {
      const { ha, service } = setup();
      const call = ha.call.bind(ha);
      jest
        .spyOn(ha, "call")
        .mockImplementation((options) =>
          options.type === HA_COMMAND.getConfig
            ? Promise.resolve({ state: "STARTING" })
            : call(options),
        );

      await expect(service.properties("sensor.not_yet")).rejects.toBeInstanceOf(HaUnreachableError);
    });
  });

  describe("update", () => {
    it("saves name, icon, labels, hidden and aliases", async () => {
      const { ha, service } = setup();

      const result = await service.update({
        entityId: SOLAR,
        changes: {
          name: "Roof",
          icon: "mdi:solar-power",
          labelIds: ["energy"],
          isHidden: true,
          aliases: ["PV", " pv "],
        },
      });

      expect(result.properties).toMatchObject({
        name: "Roof",
        icon: "mdi:solar-power",
        isHidden: true,
      });
      expect(await registryEntry(ha, SOLAR)).toMatchObject({
        labels: ["energy"],
        hidden_by: "user",
        aliases: [null, "PV"],
      });
    });

    it("keeps an alias HA has with a tab, refuses a new one with a tab (way A, 0.18.0)", async () => {
      const TAB = String.fromCharCode(9);
      const { ha, service } = setup();
      // An alias from HA's own UI or an old version, written past HomeAce
      await ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: { entity_id: SOLAR, aliases: [null, `Dach${TAB}PV`] },
      });

      await service.update({ entityId: SOLAR, changes: { aliases: [`Dach${TAB}PV`, "Sonne"] } });
      expect((await registryEntry(ha, SOLAR)).aliases).toEqual([null, `Dach${TAB}PV`, "Sonne"]);

      await expect(
        service.update({ entityId: SOLAR, changes: { aliases: ["Sonne", `Neu${TAB}PV`] } }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_NAME_CHARACTERS" } });
    });

    it("at most 50 labels; one with 60 from HA may lose one but not gain one", async () => {
      const { ha, service } = setupWithLabels({ [SOLAR]: 60, [DOOR]: 50 });

      await expect(
        service.update({ entityId: SOLAR, changes: { labelIds: labelIds(61) } }),
      ).rejects.toMatchObject({ response: { message: "TOO_MANY_LABELS", params: { max: 50 } } });
      await expect(
        service.update({ entityId: DOOR, changes: { labelIds: labelIds(51) } }),
      ).rejects.toMatchObject({ response: { message: "TOO_MANY_LABELS" } });
      expect((await registryEntry(ha, SOLAR)).labels).toHaveLength(60);

      await service.update({ entityId: SOLAR, changes: { labelIds: labelIds(59) } });
      expect((await registryEntry(ha, SOLAR)).labels).toEqual(labelIds(59));
    });

    it("refuses an area of its own without a name of its own, and keeps the rest", async () => {
      const { ha, service } = setup();

      await expect(
        service.update({ entityId: NO_OWN_NAME, changes: { areaId: "garden", icon: "mdi:lamp" } }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_AREA_NEEDS_NAME_REST_SAVED" } });
      expect(await registryEntry(ha, NO_OWN_NAME)).toMatchObject({
        area_id: null,
        icon: "mdi:lamp",
      });

      // Name and area in one call are fine
      await service.update({ entityId: NO_OWN_NAME, changes: { name: "Lamp", areaId: "garden" } });
      expect(await registryEntry(ha, NO_OWN_NAME)).toMatchObject({
        name: "Lamp",
        area_id: "garden",
      });
    });

    it("never sends an empty text as name", async () => {
      const { ha, service } = setup();

      await service.update({ entityId: SOLAR, changes: { name: "   " } });

      expect((await registryEntry(ha, SOLAR)).name).toBeNull();
    });

    it("refuses areas and labels HA does not have", async () => {
      const { service } = setup();

      await expect(
        service.update({ entityId: SOLAR, changes: { areaId: "moon" } }),
      ).rejects.toMatchObject({ response: { message: "AREA_NOT_FOUND" } });
      await expect(
        service.update({ entityId: SOLAR, changes: { labelIds: ["energy", "ghost"] } }),
      ).rejects.toMatchObject({ response: { message: "LABEL_NOT_FOUND" } });
    });

    it("changes 'Show as' within HA's group only", async () => {
      const { ha, service } = setup();

      await service.update({ entityId: DOOR, changes: { deviceClass: "window" } });
      expect((await registryEntry(ha, DOOR)).device_class).toBe("window");

      await expect(
        service.update({ entityId: DOOR, changes: { deviceClass: "smoke" } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_DEVICE_CLASS_NOT_OFFERED" } });
      await expect(
        service.update({ entityId: SOLAR, changes: { deviceClass: "window" } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_DEVICE_CLASS_NOT_OFFERED" } });
    });

    it("refuses changes to an entity without a registry entry", async () => {
      await expect(
        setup().service.update({ entityId: STATE_ONLY, changes: { icon: "mdi:x" } }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_NOT_IN_REGISTRY" } });
    });

    it("disables and enables again; the state goes and comes back", async () => {
      const { ha, service } = setup();

      await service.update({ entityId: SOLAR, changes: { isDisabled: true } });
      expect(await stateOf(ha, SOLAR)).toBeUndefined();

      const result = await service.update({ entityId: SOLAR, changes: { isDisabled: false } });
      expect(result.properties.isDisabled).toBe(false);
      expect(await stateOf(ha, SOLAR)).toBeDefined();
    });
  });

  describe("enabling while the device or integration is off", () => {
    function withRegistry(
      entry: Partial<HaEntityRegistryEntry>,
      updated: Partial<HaEntityRegistryEntry>,
    ) {
      const full = {
        entity_id: SOLAR,
        labels: [],
        platform: "demo",
        ...entry,
      } as HaEntityRegistryEntry;
      const call = jest.fn(({ type }: { type: string }) => {
        if (type === HA_COMMAND.entityRegistryGet) return Promise.resolve(full);
        if (type === HA_COMMAND.entityRegistryUpdate) {
          return Promise.resolve({ entity_entry: { ...full, ...updated } });
        }
        return Promise.resolve([]);
      });
      const snapshot = jest.fn(() => Promise.resolve({ a: {} }));
      const ha = { call, snapshot } as unknown as HaConnectionService;
      const overlay = new MemoryOverlayRepository({}) as OverlayRepository;
      const afterEnabled = jest.fn().mockResolvedValue("done");
      const flowSetUp = { afterEnabled } as unknown as FlowSetUp;

      return { call, afterEnabled, service: new EntitiesService(ha, overlay, flowSetUp) };
    }

    it("lets HA set up an automation that was disabled (Fund 112), one or several", async () => {
      const FLOW = "automation.flur";
      const { afterEnabled, service } = withRegistry(
        { entity_id: FLOW, disabled_by: "user" },
        { disabled_by: null },
      );

      const result = await service.update({ entityId: FLOW, changes: { isDisabled: false } });

      expect(afterEnabled).toHaveBeenCalledWith(FLOW);
      expect(result.flowSetUp).toBe("done");
    });

    it("reloads nothing when the entity was not disabled or HA did not enable it", async () => {
      const wasOn = withRegistry({ disabled_by: null }, { disabled_by: null });
      const result = await wasOn.service.update({
        entityId: SOLAR,
        changes: { isDisabled: false },
      });
      const noEffect = withRegistry({ disabled_by: "user" }, { disabled_by: "device" });
      await noEffect.service
        .update({ entityId: SOLAR, changes: { isDisabled: false } })
        .catch(() => null);

      expect(result.flowSetUp).toBeNull();
      expect(wasOn.afterEnabled).not.toHaveBeenCalled();
      expect(noEffect.afterEnabled).not.toHaveBeenCalled();
    });

    it("says so before asking HA", async () => {
      const { call, service } = withRegistry({ disabled_by: "device" }, {});

      await expect(
        service.update({ entityId: SOLAR, changes: { isDisabled: false } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_ENABLE_BLOCKED_DEVICE" } });
      expect(call).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: HA_COMMAND.entityRegistryUpdate }),
      );

      await expect(
        withRegistry({ disabled_by: "config_entry" }, {}).service.update({
          entityId: SOLAR,
          changes: { isDisabled: false },
        }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_ENABLE_BLOCKED_INTEGRATION" } });
    });

    it("does not take HA's 'ok' for done when the entity stays disabled", async () => {
      const { service } = withRegistry({ disabled_by: "user" }, { disabled_by: "device" });

      await expect(
        service.update({ entityId: SOLAR, changes: { isDisabled: false } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_ENABLE_NO_EFFECT" } });
    });
  });

  describe("updateDisplay", () => {
    it("changes the unit from HA's list; HA converts the state", async () => {
      const { ha, service } = setup();

      const properties = await service.updateDisplay({
        entityId: SOLAR,
        changes: { unit: "kW", precision: 2 },
      });

      expect(properties.display).toMatchObject({ unit: "kW", precision: 2 });
      expect((await stateOf(ha, SOLAR))?.state).toBe("3.42");
    });

    it("refuses units and decimal places HA does not offer", async () => {
      const { service } = setup();

      await expect(
        service.updateDisplay({ entityId: SOLAR, changes: { unit: "bananas" } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_UNIT_NOT_OFFERED" } });
      await expect(
        service.updateDisplay({ entityId: NO_OWN_NAME, changes: { precision: 1 } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_PRECISION_NOT_OFFERED" } });
      await expect(
        service.updateDisplay({ entityId: SOLAR, changes: { precision: 9 } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_PRECISION_NOT_OFFERED" } });
    });

    it("writes the options of the entity's own domain only, and keeps the other keys", async () => {
      const entry = {
        entity_id: SOLAR,
        labels: [],
        platform: "demo",
        original_device_class: "power",
        options: { sensor: { suggested_display_precision: 1 }, lock: { default_code: "4711" } },
      } as unknown as HaEntityRegistryEntry;
      const call = jest.fn(({ type }: { type: string }) => {
        if (type === HA_COMMAND.entityRegistryGet) return Promise.resolve(entry);
        if (type === HA_COMMAND.sensorConvertibleUnits)
          return Promise.resolve({ units: ["W", "kW"] });
        return Promise.resolve([]);
      });
      const snapshot = jest.fn(() =>
        Promise.resolve({ a: { [SOLAR]: { s: "3420", a: { unit_of_measurement: "W" } } } }),
      );
      const service = new EntitiesService(
        { call, snapshot } as unknown as HaConnectionService,
        new MemoryOverlayRepository({}),
        flowSetUpStub(),
      );

      const properties = await service.updateDisplay({ entityId: SOLAR, changes: { unit: "kW" } });

      expect(call).toHaveBeenCalledWith({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: {
          entity_id: SOLAR,
          options_domain: "sensor",
          options: { suggested_display_precision: 1, unit_of_measurement: "kW" },
        },
      });
      expect(JSON.stringify(properties)).not.toContain("4711");
    });
  });

  describe("updateDeviceArea", () => {
    it("moves the device; its entities without an area of their own follow", async () => {
      const { ha, service } = setup();

      const result = await service.updateDeviceArea({ entityId: NO_OWN_NAME, areaId: "garden" });

      const devices = await ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList });
      expect(devices.find((device) => device.id === result.deviceId)?.area_id).toBe("garden");
      expect(result).toMatchObject({ deviceName: "Terrace light" });
      expect(result.followingEntityIds).toContain(NO_OWN_NAME);
    });

    it("needs a device, an area HA has and an explicit choice", async () => {
      const { service } = setup();

      await expect(
        service.updateDeviceArea({ entityId: NO_OWN_NAME, areaId: undefined }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_DEVICE_AREA_MISSING" } });
      await expect(
        service.updateDeviceArea({ entityId: NO_OWN_NAME, areaId: "moon" }),
      ).rejects.toMatchObject({ response: { message: "AREA_NOT_FOUND" } });
      await expect(
        service.updateDeviceArea({ entityId: STATE_ONLY, areaId: "garden" }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_NOT_IN_REGISTRY" } });
    });
  });

  describe("updateExtras", () => {
    it("keeps favorite and note of any entity, also without a registry entry", async () => {
      const { service } = setup();

      await service.updateExtras({
        entityId: STATE_ONLY,
        extras: { isFavorite: true, note: " Hm " },
      });

      expect(await service.extras()).toEqual({
        favorites: [STATE_ONLY],
        notes: { [STATE_ONLY]: "Hm" },
      });
      await expect(
        service.updateExtras({ entityId: "light.nowhere", extras: { isFavorite: true } }),
      ).rejects.toMatchObject({ response: { message: "ENTITY_NOT_FOUND" } });
    });
  });

  describe("updateMany", () => {
    // Fund 5 of the counter-review of Session 149: each enabled flow was reloaded and waited for alone
    it("sets up the automations it enabled together, once at the end", async () => {
      const { ha, overlay } = setup();
      const afterEnabled = jest.fn();
      const afterEnabledMany = jest.fn((ids: string[]) =>
        Promise.resolve(new Map(ids.map((id) => [id, "done"]))),
      );
      const flowSetUp = { afterEnabled, afterEnabledMany } as unknown as FlowSetUp;
      const service = new EntitiesService(ha, overlay, flowSetUp);
      const flows = ["automation.terrace_light_on_motion", "automation.retract_awning_in_wind"];
      await service.updateMany({ entityIds: flows, changes: { isDisabled: true } });

      const results = await service.updateMany({
        entityIds: [flows[0], SOLAR, flows[1]],
        changes: { isDisabled: false },
      });

      expect(afterEnabledMany.mock.calls).toEqual([[[]], [flows]]);
      expect(afterEnabled).not.toHaveBeenCalled();
      expect(results.map((result) => result.flowSetUp)).toEqual(["done", undefined, "done"]);
    });

    it("adds and takes away labels, never replaces them", async () => {
      const { ha, service } = setup();
      await service.update({ entityId: SOLAR, changes: { labelIds: ["weather"] } });

      const results = await service.updateMany({
        entityIds: [SOLAR, DOOR],
        changes: { addLabelIds: ["energy"], removeLabelIds: ["weather"] },
      });

      expect(results.every((result) => result.isOk)).toBe(true);
      expect((await registryEntry(ha, SOLAR)).labels).toEqual(["energy"]);
      expect((await registryEntry(ha, DOOR)).labels).toContain("energy");
    });

    it("at most 50 labels per entity, each on its own; one with more from HA may lose some", async () => {
      const { ha, service } = setupWithLabels({ [SOLAR]: 60, [DOOR]: 50 });

      const added = await service.updateMany({
        entityIds: [SOLAR, DOOR, NO_OWN_NAME],
        changes: { addLabelIds: ["label_60"] },
      });

      const refusedFor = (entityId: string) => ({
        entityId,
        isOk: false,
        message: "TOO_MANY_LABELS",
        params: { max: 50 },
      });
      expect(added).toEqual([
        refusedFor(SOLAR),
        refusedFor(DOOR),
        { entityId: NO_OWN_NAME, isOk: true },
      ]);
      expect((await registryEntry(ha, SOLAR)).labels).toHaveLength(60);

      const removed = await service.updateMany({
        entityIds: [SOLAR],
        changes: { removeLabelIds: ["label_0"] },
      });
      expect(removed).toEqual([{ entityId: SOLAR, isOk: true }]);
      expect((await registryEntry(ha, SOLAR)).labels).toHaveLength(59);
    });

    it("goes on after a refusal and says why for each", async () => {
      const { service } = setup();

      const results = await service.updateMany({
        entityIds: [NO_OWN_NAME, SOLAR, STATE_ONLY],
        changes: { areaId: "garden" },
      });

      expect(results).toEqual([
        { entityId: NO_OWN_NAME, isOk: false, message: "ENTRY_AREA_NEEDS_NAME", params: undefined },
        { entityId: SOLAR, isOk: true },
        { entityId: STATE_ONLY, isOk: false, message: "ENTRY_NOT_IN_REGISTRY" },
      ]);
    });

    it("moves the device instead when asked, once per device", async () => {
      const { ha, service } = setup();

      const [result] = await service.updateMany({
        entityIds: [NO_OWN_NAME],
        changes: { areaId: "garden", useDeviceArea: true },
      });

      expect(result).toMatchObject({ isOk: true, message: "ENTITY_DEVICE_AREA_SAVED" });
      const devices = await ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList });
      expect(devices.find((device) => device.name === "Terrace light")?.area_id).toBe("garden");
    });

    it("sets favorite and note also for entities without a registry entry", async () => {
      const { service } = setup();

      const results = await service.updateMany({
        entityIds: [SOLAR, STATE_ONLY],
        changes: { isFavorite: true },
      });

      expect(results.every((result) => result.isOk)).toBe(true);
      expect((await service.extras()).favorites).toEqual([SOLAR, STATE_ONLY]);
    });

    it("asks HA for areas and labels once, not once per entity", async () => {
      const { ha, service } = setup();
      const call = jest.spyOn(ha, "call");

      const results = await service.updateMany({
        entityIds: [SOLAR, DOOR, NO_OWN_NAME],
        changes: { areaId: "garden", useDeviceArea: true, addLabelIds: ["energy"] },
      });

      expect(results.every((result) => result.isOk)).toBe(true);
      const asked = (type: string) => call.mock.calls.filter(([options]) => options.type === type);
      expect(asked(HA_COMMAND.areaRegistryList)).toHaveLength(1);
      expect(asked(HA_COMMAND.labelRegistryList)).toHaveLength(1);
    });

    it("refuses an unknown area before touching anything", async () => {
      await expect(
        setup().service.updateMany({ entityIds: [SOLAR], changes: { areaId: "moon" } }),
      ).rejects.toMatchObject({ response: { message: "AREA_NOT_FOUND" } });
    });
  });

  it("passes on HA's own reason when it refuses", async () => {
    const call = jest.fn(({ type }: { type: string }) => {
      if (type === HA_COMMAND.entityRegistryGet) {
        return Promise.resolve({ entity_id: SOLAR, labels: [], platform: "demo" });
      }
      if (type === HA_COMMAND.entityRegistryUpdate) {
        return Promise.reject(new HaCommandError("invalid_format", "No way"));
      }
      return Promise.resolve([]);
    });
    const service = new EntitiesService(
      {
        call,
        snapshot: jest.fn(() => Promise.resolve({ a: {} })),
      } as unknown as HaConnectionService,
      new MemoryOverlayRepository({}),
      flowSetUpStub(),
    );

    await expect(
      service.update({ entityId: SOLAR, changes: { icon: "mdi:x" } }),
    ).rejects.toMatchObject({
      response: { message: "ENTRY_UPDATE_REFUSED", params: { reason: "No way" } },
    });
  });
});
