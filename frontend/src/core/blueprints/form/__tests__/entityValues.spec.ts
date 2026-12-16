// Copied from core/blueprints/form/__tests__/entityValues.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { entityIdsAsValue, isEntityValueKey } from "../entityValues";

describe("entityIdsAsValue", () => {
  it("names a helper at the keys that take a time or a number", () => {
    for (const key of ["at", "after", "before", "above", "below"]) {
      expect(entityIdsAsValue({ key, value: "input_datetime.wake_up" })).toEqual([
        "input_datetime.wake_up",
      ]);
    }
  });

  it("takes any domain at those keys, but a state only an input helper", () => {
    expect(entityIdsAsValue({ key: "above", value: "sensor.lux" })).toEqual(["sensor.lux"]);
    expect(entityIdsAsValue({ key: "state", value: "input_select.mode" })).toEqual([
      "input_select.mode",
    ]);
    expect(entityIdsAsValue({ key: "state", value: "light.kitchen" })).toEqual([]);
    expect(entityIdsAsValue({ key: "state", value: "input_button.x" })).toEqual([]);
  });

  it("keeps numbers and times as values", () => {
    expect(entityIdsAsValue({ key: "above", value: "20.5" })).toEqual([]);
    expect(entityIdsAsValue({ key: "above", value: "1.5" })).toEqual([]);
    expect(entityIdsAsValue({ key: "at", value: "07:00:00" })).toEqual([]);
    expect(entityIdsAsValue({ key: "above", value: 20 })).toEqual([]);
  });

  it("takes a list only when every item is an entity", () => {
    expect(
      entityIdsAsValue({ key: "at", value: ["input_datetime.a", "input_datetime.b"] }),
    ).toEqual(["input_datetime.a", "input_datetime.b"]);
    expect(entityIdsAsValue({ key: "at", value: ["07:00:00", "input_datetime.a"] })).toEqual([]);
    expect(entityIdsAsValue({ key: "at", value: [] })).toEqual([]);
  });

  it("takes nothing at other keys", () => {
    expect(entityIdsAsValue({ key: "entity_id", value: "light.kitchen" })).toEqual([]);
    expect(entityIdsAsValue({ key: "for", value: "sensor.x" })).toEqual([]);
  });

  it("takes no entity from a value of another type", () => {
    expect(entityIdsAsValue({ key: "at", value: null })).toEqual([]);
    expect(entityIdsAsValue({ key: "at", value: { a: 1 } })).toEqual([]);
  });
});

describe("isEntityValueKey", () => {
  it("is true for the keys that may hold an entity and the state key", () => {
    for (const key of ["at", "after", "before", "above", "below", "state"]) {
      expect(isEntityValueKey(key)).toBe(true);
    }
  });

  it("is false for the others", () => {
    for (const key of ["entity_id", "for", "to", ""]) {
      expect(isEntityValueKey(key)).toBe(false);
    }
  });
});
