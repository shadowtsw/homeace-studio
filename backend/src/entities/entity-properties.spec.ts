import type { HaEntityRegistryEntry } from "../ha/ha.types";
import {
  canSetPrecision,
  deviceClassChoices,
  hasOwnName,
  isPrecision,
  mergeDisplayOptions,
  toEntityProperties,
} from "./entity-properties";

function registryEntry(fields: Partial<HaEntityRegistryEntry> = {}): HaEntityRegistryEntry {
  return {
    entity_id: "sensor.washer_power",
    unique_id: "1",
    name: null,
    original_name: "Power",
    icon: null,
    platform: "demo",
    config_entry_id: null,
    categories: {},
    labels: [],
    area_id: null,
    device_id: "washer",
    disabled_by: null,
    hidden_by: null,
    ...fields,
  };
}

describe("hasOwnName", () => {
  it("is true without a device, with a name of the user or a name of the integration", () => {
    expect(hasOwnName({ entry: registryEntry({ device_id: null }), deviceName: null })).toBe(true);
    expect(
      hasOwnName({
        entry: registryEntry({ original_name: null, name: "Drum" }),
        deviceName: "Washer",
      }),
    ).toBe(true);
    expect(hasOwnName({ entry: registryEntry(), deviceName: "Washer" })).toBe(true);
  });

  it("is false for an entity named like its device, or without any name", () => {
    expect(
      hasOwnName({ entry: registryEntry({ original_name: "washer" }), deviceName: "Washer" }),
    ).toBe(false);
    expect(
      hasOwnName({ entry: registryEntry({ original_name: null }), deviceName: "Washer" }),
    ).toBe(false);
    // An empty text from somewhere counts as no name, like in HA
    expect(
      hasOwnName({
        entry: registryEntry({ name: "  ", original_name: null }),
        deviceName: "Washer",
      }),
    ).toBe(false);
  });
});

describe("deviceClassChoices", () => {
  it("offers the group of the current device class, like HA", () => {
    expect(deviceClassChoices({ domain: "binary_sensor", deviceClass: "door" })).toEqual([
      "window",
      "door",
      "garage_door",
      "opening",
    ]);
    expect(deviceClassChoices({ domain: "cover", deviceClass: "shutter" })).toContain("awning");
  });

  it("offers nothing for a group of one, other domains, no device class or template sensors", () => {
    expect(deviceClassChoices({ domain: "binary_sensor", deviceClass: "lock" })).toEqual([]);
    expect(deviceClassChoices({ domain: "sensor", deviceClass: "power" })).toEqual([]);
    expect(deviceClassChoices({ domain: "binary_sensor", deviceClass: null })).toEqual([]);
    expect(
      deviceClassChoices({
        domain: "binary_sensor",
        deviceClass: "door",
        platform: "template",
        configEntryId: "abc",
      }),
    ).toEqual([]);
  });
});

describe("canSetPrecision and isPrecision", () => {
  it("allows decimal places for numeric sensors only", () => {
    const state = (attributes: Record<string, unknown>) => ({
      entity_id: "sensor.x",
      state: "1",
      attributes,
    });

    expect(canSetPrecision({ domain: "sensor", deviceClass: "power", state: undefined })).toBe(
      true,
    );
    expect(
      canSetPrecision({
        domain: "sensor",
        deviceClass: null,
        state: state({ unit_of_measurement: "W" }),
      }),
    ).toBe(true);
    expect(canSetPrecision({ domain: "sensor", deviceClass: "timestamp", state: state({}) })).toBe(
      false,
    );
    expect(canSetPrecision({ domain: "number", deviceClass: "power", state: undefined })).toBe(
      false,
    );
  });

  it("takes 0 to 6 and null", () => {
    expect([0, 6, null].every(isPrecision)).toBe(true);
    expect([-1, 7, 1.5, "2", undefined].some(isPrecision)).toBe(false);
  });
});

describe("mergeDisplayOptions", () => {
  it("keeps what HA has and sends unit and decimal places together", () => {
    const current = { display_precision: 1, suggested_display_precision: 2 };

    expect(mergeDisplayOptions({ current, unit: "kW" })).toEqual({
      display_precision: 1,
      suggested_display_precision: 2,
      unit_of_measurement: "kW",
    });
    expect(
      mergeDisplayOptions({ current: { unit_of_measurement: "kW" }, unit: null, precision: null }),
    ).toEqual({ display_precision: null });
  });
});

describe("toEntityProperties", () => {
  it("never carries the options, where the code of a lock or alarm panel can be", () => {
    const entry = registryEntry({
      entity_id: "lock.front_door",
      options: { lock: { default_code: "4711" }, sensor: { display_precision: 2 } },
    });

    const properties = toEntityProperties({
      entityId: "lock.front_door",
      entry,
      state: { entity_id: "lock.front_door", state: "locked", attributes: {} },
      device: undefined,
      deviceName: null,
      deviceAreaId: null,
      deviceEntityCount: 0,
      isFavorite: false,
      note: null,
    });

    expect(JSON.stringify(properties)).not.toContain("4711");
    expect(properties).not.toHaveProperty("options");
  });

  it("says who disabled it and whether it can be enabled, and gives HA's own ID of it", () => {
    const properties = toEntityProperties({
      entityId: "sensor.washer_power",
      entry: registryEntry({ id: "4f2a", disabled_by: "device", hidden_by: "integration" }),
      state: undefined,
      device: undefined,
      deviceName: "Washer",
      deviceAreaId: "laundry",
      deviceEntityCount: 3,
      isFavorite: true,
      note: "Basement",
    });

    expect(properties).toMatchObject({
      registryId: "4f2a",
      isDisabled: true,
      disabledBy: "device",
      canEnable: false,
      isHidden: true,
      hiddenBy: "integration",
      hasOwnName: true,
      isFavorite: true,
      note: "Basement",
    });
  });
});
