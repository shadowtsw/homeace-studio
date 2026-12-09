// Copied from core/sensors/__tests__/sensorClasses.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  BINARY_SENSOR_DEVICE_CLASSES,
  DEVICE_CLASS_STATE_CLASSES,
  DEVICE_CLASS_UNITS,
  NON_NUMERIC_DEVICE_CLASSES,
  SENSOR_DEVICE_CLASSES,
  STATE_CLASSES,
  stateClassesFor,
  unitsFor,
} from "../sensorClasses";

describe("sensorClasses: HA's table of what a sensor may have", () => {
  it("knows every device class only once, and only the ones it lists", () => {
    expect(new Set(SENSOR_DEVICE_CLASSES).size).toBe(SENSOR_DEVICE_CLASSES.length);
    expect(new Set(BINARY_SENSOR_DEVICE_CLASSES).size).toBe(BINARY_SENSOR_DEVICE_CLASSES.length);
    const known = new Set<string>(SENSOR_DEVICE_CLASSES);
    for (const key of [
      ...Object.keys(DEVICE_CLASS_UNITS),
      ...Object.keys(DEVICE_CLASS_STATE_CLASSES),
      ...NON_NUMERIC_DEVICE_CLASSES,
    ]) {
      expect([...known]).toContain(key);
    }
  });

  it("names only state classes HA has", () => {
    for (const classes of Object.values(DEVICE_CLASS_STATE_CLASSES))
      for (const stateClass of classes) expect(STATE_CLASSES).toContain(stateClass);
  });

  it("units: any without a class, none for dates and texts, the list otherwise", () => {
    expect(unitsFor(null)).toBeNull();
    expect(unitsFor("enum")).toEqual([null]);
    expect(unitsFor("power")).toContain("W");
    expect(unitsFor("power")).not.toContain(null);
    // A class a newer HA brought: any unit, HA decides
    expect(unitsFor("something_new")).toBeNull();
  });

  it("state classes: every one without a class, the class's own otherwise", () => {
    expect(stateClassesFor(null)).toEqual(STATE_CLASSES);
    expect(stateClassesFor("energy")).toEqual(["total", "total_increasing"]);
    expect(stateClassesFor("something_new")).toEqual(STATE_CLASSES);
  });
});
