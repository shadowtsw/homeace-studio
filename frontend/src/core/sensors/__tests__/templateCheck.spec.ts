// Copied from core/sensors/__tests__/templateCheck.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  TEMPLATE_MAX_LENGTH,
  TEMPLATE_PROBLEM,
  TEMPLATE_UNIT_MAX_LENGTH,
  templateProblemOf,
  type TemplateSettings,
} from "../templateCheck";

const sensor = (changes: Partial<TemplateSettings> = {}): TemplateSettings => ({
  state: "{{ 1 }}",
  deviceClass: null,
  stateClass: null,
  unit: null,
  ...changes,
});
const problemOf = (changes: Partial<TemplateSettings>) =>
  templateProblemOf({ kind: "sensor", settings: sensor(changes) });

describe("templateProblemOf: one check for the form and the backend (review 0.17, 9a)", () => {
  it("takes what HA takes", () => {
    expect(problemOf({})).toBeNull();
    expect(problemOf({ deviceClass: "power", unit: "W", stateClass: "measurement" })).toBeNull();
    expect(problemOf({ unit: "Stück" })).toBeNull();
    expect(
      templateProblemOf({ kind: "binary_sensor", settings: { state: "on", deviceClass: "door" } }),
    ).toBeNull();
  });

  it("names an empty or too long formula", () => {
    expect(problemOf({ state: "  " })).toBe(TEMPLATE_PROBLEM.stateEmpty);
    expect(problemOf({ state: "x".repeat(TEMPLATE_MAX_LENGTH + 1) })).toBe(
      TEMPLATE_PROBLEM.stateTooLong,
    );
  });

  it("names a device class HA does not know for the kind", () => {
    expect(problemOf({ deviceClass: "door" })).toBe(TEMPLATE_PROBLEM.deviceClassUnknown);
    expect(
      templateProblemOf({
        kind: "binary_sensor",
        settings: { state: "on", deviceClass: "temperature" },
      }),
    ).toBe(TEMPLATE_PROBLEM.deviceClassUnknown);
  });

  it("names a free unit that is too long or has control characters", () => {
    expect(problemOf({ unit: "x".repeat(TEMPLATE_UNIT_MAX_LENGTH + 1) })).toBe(
      TEMPLATE_PROBLEM.unitFormat,
    );
    expect(problemOf({ unit: "k\u0007W" })).toBe(TEMPLATE_PROBLEM.unitFormat);
    expect(problemOf({ unit: " " })).toBe(TEMPLATE_PROBLEM.unitFormat);
  });

  it("names a unit or state class the device class does not allow", () => {
    expect(problemOf({ deviceClass: "power" })).toBe(TEMPLATE_PROBLEM.unitMissing);
    expect(problemOf({ deviceClass: "power", unit: "°C" })).toBe(TEMPLATE_PROBLEM.unitNotAllowed);
    expect(problemOf({ deviceClass: "timestamp", stateClass: "measurement" })).toBe(
      TEMPLATE_PROBLEM.stateClassNotAllowed,
    );
  });
});
