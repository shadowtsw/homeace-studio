import { describe, expect, it } from "vitest";

import type { EntityOption } from "@/types/editor";
import type { EntityProperties } from "@/types/entity";

import {
  canOwnArea,
  entityFormChanges,
  entityFormValuesOf,
  isNamedLikeDevice,
} from "../entityForm";

function properties(overrides: Partial<EntityProperties> = {}): EntityProperties {
  return {
    entityId: "sensor.washer",
    domain: "sensor",
    isInRegistry: true,
    name: null,
    originalName: null,
    displayName: "Washer",
    icon: null,
    originalIcon: null,
    deviceId: "device-1",
    deviceName: "Washer",
    deviceAreaId: "cellar",
    deviceEntityCount: 7,
    areaId: null,
    hasOwnName: false,
    labelIds: ["power"],
    aliases: [],
    isHidden: false,
    hiddenBy: null,
    isDisabled: false,
    disabledBy: null,
    canEnable: true,
    display: {
      deviceClass: null,
      isDeviceClassChanged: false,
      deviceClassChoices: [],
      unit: null,
      unitChoices: [],
      precision: null,
      suggestedPrecision: null,
      canSetPrecision: false,
    },
    isFavorite: false,
    note: null,
    ...overrides,
  };
}

describe("canOwnArea", () => {
  it("allows an own area without a device or with a name of its own", () => {
    expect(canOwnArea({ properties: properties({ deviceId: null }), name: "" })).toBe(true);
    expect(canOwnArea({ properties: properties(), name: "Power" })).toBe(true);
    expect(canOwnArea({ properties: properties({ originalName: "Power" }), name: "" })).toBe(true);
  });

  it("keeps the area at the device for an entity named like it", () => {
    expect(canOwnArea({ properties: properties(), name: "  " })).toBe(false);
  });

  it("counts the integration's name only when it is not just the device's, like the backend", () => {
    // Review R6: the integration calls it "washer" on the device "Washer"
    expect(canOwnArea({ properties: properties({ originalName: "washer" }), name: "" })).toBe(
      false,
    );
    expect(canOwnArea({ properties: properties({ originalName: " " }), name: "" })).toBe(false);
    expect(
      canOwnArea({ properties: properties({ originalName: "Power", deviceName: null }), name: "" }),
    ).toBe(true);
  });
});

describe("entityFormChanges", () => {
  it("sends only what changed, labels applied to the ones it has now", () => {
    const current = properties({ labelIds: ["power", "cellar"] });
    const base = entityFormValuesOf(properties());
    const form = { ...base, name: "Power", labelIds: ["power", "energy"] };

    expect(entityFormChanges({ form, base, properties: current })).toEqual({
      name: "Power",
      labelIds: ["power", "cellar", "energy"],
    });
  });

  it("drops an own area when the name goes (HA keeps the area at the device then)", () => {
    const current = properties({ name: "Power", areaId: "bath", hasOwnName: true });
    const base = entityFormValuesOf(current);
    const form = { ...base, name: "" };

    expect(entityFormChanges({ form, base, properties: current })).toEqual({
      name: "",
      areaId: null,
    });
  });

  it("saves name and area together for an entity that gets its own name", () => {
    const base = entityFormValuesOf(properties());
    const form = { ...base, name: "Power", areaId: "bath" };

    expect(entityFormChanges({ form, base, properties: properties() })).toEqual({
      name: "Power",
      areaId: "bath",
    });
  });
});

describe("isNamedLikeDevice", () => {
  const option = (overrides: Partial<EntityOption>) =>
    ({ deviceId: "d", deviceName: "Washer", name: "Washer", ...overrides }) as EntityOption;

  it("tells an entity named like its device from one with a name of its own", () => {
    expect(isNamedLikeDevice(option({}))).toBe(true);
    expect(isNamedLikeDevice(option({ name: "Washer Power" }))).toBe(false);
    expect(isNamedLikeDevice(option({ deviceId: null }))).toBe(false);
  });
});
