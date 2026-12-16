import { describe, expect, it } from "vitest";

import type { EntityOption } from "@/types/editor";

import { selfKindOf, slotTileAnswer } from "../slotTileDrop";

function entity(entityId: string, overrides: Partial<EntityOption> = {}): EntityOption {
  return {
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "off",
    unit: null,
    deviceClass: null,
    options: null,
    deviceId: null,
    deviceName: null,
    areaId: null,
    areaName: null,
    labels: [],
    categoryPath: null,
    isInRegistry: true,
    labelIds: [],
    isHidden: false,
    isDisabled: false,
    ...overrides,
  };
}

const script = entity("script.evening");
const scene = entity("scene.cosy");
const light = entity("light.hall");
const motion = entity("binary_sensor.hall", { deviceClass: "motion" });
const temperature = entity("sensor.cellar", {
  deviceClass: "temperature",
  state: "12",
  unit: "°C",
});

const answer = (item: EntityOption, section: "action" | "condition" | "trigger", selfId = "") =>
  slotTileAnswer({ entity: item, section, catalog: null, eventHistory: null, selfId });

describe("slotTileAnswer: the tile of a place answers as its place (0.17.0, Fund 26)", () => {
  it("an action place: a script asks, a scene goes in at once, a sensor says why not", () => {
    expect(answer(script, "action")).toEqual({ isOk: true, direct: null });
    expect(answer(scene, "action")).toMatchObject({
      isOk: true,
      direct: { item: { action: "scene.turn_on", target: { entity_id: "scene.cosy" } } },
    });
    expect(answer(light, "action")).toEqual({ isOk: true, direct: null });
    expect(answer(motion, "action")).toEqual({ isOk: false, whyKey: "flow.drop.why.sensor" });
    expect(answer(temperature, "action")).toEqual({ isOk: false, whyKey: "flow.drop.why.measure" });
  });

  it("a trigger place takes what the flow's own place takes, scripts and scenes too", () => {
    expect(answer(light, "trigger")).toEqual({ isOk: true, direct: null });
    expect(answer(motion, "trigger")).toEqual({ isOk: true, direct: null });
    // No reason of their own: the place offers them as the flow's own "Wenn" does
    expect(answer(script, "trigger").isOk).toBe(true);
    expect(answer(scene, "trigger").isOk).toBe(true);
  });

  it("a condition place: states can be checked, a scene cannot", () => {
    expect(answer(motion, "condition")).toEqual({ isOk: true, direct: null });
    expect(answer(scene, "condition")).toEqual({
      isOk: false,
      whyKey: "flow.drop.why.noCondition",
    });
  });

  it("refuses a disabled entity and the open entry itself", () => {
    expect(answer(entity("light.old", { isDisabled: true }), "action")).toEqual({
      isOk: false,
      whyKey: "flow.drop.why.disabled",
    });
    expect(answer(script, "action", "script.evening")).toEqual({
      isOk: false,
      whyKey: "blueprints.fill.list.selfWhy.script",
    });
    expect(answer(script, "action", "automation.door").isOk).toBe(true);
  });

  it("names the kind of the open entry", () => {
    expect(selfKindOf("script.evening")).toBe("script");
    expect(selfKindOf("automation.door")).toBe("automation");
  });
});
