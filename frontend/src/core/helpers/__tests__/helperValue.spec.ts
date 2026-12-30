// Copied from core/helpers/__tests__/helperValue.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { readHelperValue, valueHelperKindOf, type ValueHelperKind } from "../helperValue";

const read = (kind: ValueHelperKind, state: string, attributes: unknown) =>
  readHelperValue({ kind, state: { state, attributes } });

describe("valueHelperKindOf", () => {
  it("knows the six kinds by the entity ID", () => {
    expect(valueHelperKindOf("input_number.level")).toBe("input_number");
    expect(valueHelperKindOf("timer.tea")).toBe("timer");
  });

  it("knows nothing else", () => {
    const others = [
      "light.a",
      "input_boolean.a",
      "input_button.a",
      "schedule.a",
      "counter",
      "",
      ".",
    ];

    expect(others.map(valueHelperKindOf)).toEqual(others.map(() => null));
    expect(valueHelperKindOf("toString.a")).toBeNull();
    expect(valueHelperKindOf(" counter.a")).toBeNull();
  });
});

describe("readHelperValue", () => {
  it("reads a number with its limits", () => {
    const attributes = { min: 0, max: 100, step: 5, initial: null, unit_of_measurement: "min" };

    expect(read("input_number", "50.0", { ...attributes, editable: true })).toEqual({
      kind: "input_number",
      isAvailable: true,
      now: 50,
      min: 0,
      max: 100,
      step: 5,
      unit: "min",
      initial: null,
    });
  });

  it("reads a text, also one that is a password", () => {
    const attributes = { min: 2, max: 10, pattern: null, mode: "password" };

    expect(read("input_text", "", attributes)).toEqual({
      kind: "input_text",
      isAvailable: true,
      now: "",
      min: 2,
      max: 10,
      pattern: null,
      isSecret: true,
    });
  });

  it("takes a text for a password unless HA says it is none", () => {
    const attributes = { min: 0, max: 10 };

    expect(read("input_text", "a", { ...attributes, mode: "text" })).toMatchObject({
      isSecret: false,
    });
    expect(read("input_text", "a", attributes)).toMatchObject({ isSecret: true });
    expect(read("input_text", "a", { ...attributes, mode: "later" })).toMatchObject({
      isSecret: true,
    });
  });

  it("reads the parts of a date and a time", () => {
    const both = { has_date: true, has_time: true };
    const time = { has_date: false, has_time: true };

    expect(read("input_datetime", "2026-12-29 07:30:00", both)).toMatchObject({
      date: "2026-12-29",
      time: "07:30:00",
    });
    expect(read("input_datetime", "07:30:00", time)).toMatchObject({
      date: null,
      time: "07:30:00",
    });
  });

  it("reads an option, a counter and a timer", () => {
    expect(read("input_select", "b", { options: ["a", "b"] })).toMatchObject({ now: "b" });
    expect(read("counter", "3", { step: 2, maximum: 5 })).toMatchObject({
      now: 3,
      min: null,
      max: 5,
    });
    expect(read("timer", "paused", { duration: "0:05:00" })).toMatchObject({ now: "paused" });
  });

  it("keeps a helper without a value yet settable", () => {
    const value = read("input_text", "unknown", { min: 0, max: 10 });

    expect(value).toMatchObject({ isAvailable: true, now: null });
  });

  it("is not available without a state or without the attributes of its kind", () => {
    const missing = { kind: "input_number", isAvailable: false };

    expect(readHelperValue({ kind: "input_number", state: null })).toEqual(missing);
    expect(read("input_number", "unavailable", { friendly_name: "Level" })).toEqual(missing);
    expect(read("input_number", "5", { min: "0", max: 10 })).toEqual(missing);
    expect(read("input_number", "5", null)).toEqual(missing);
    expect(read("input_text", "unavailable", { min: 0, max: 20 })).toMatchObject({
      isAvailable: true,
      now: "unavailable",
    });
  });
});
