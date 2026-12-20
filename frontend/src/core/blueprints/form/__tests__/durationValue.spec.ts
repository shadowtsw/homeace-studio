// Copied from core/blueprints/form/__tests__/durationValue.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "../../import/blueprintFormat";
import { buildForm, FIELD_STATE, VALUE_PROBLEM, type FormInput } from "../formModel";
import { isReadableDuration } from "../durationValue";
import { home } from "../../__tests__/fixtures";

describe("isReadableDuration", () => {
  it("takes every way HA reads a duration", () => {
    expect(isReadableDuration("0:05:00")).toBe(true);
    expect(isReadableDuration("00:05")).toBe(true);
    expect(isReadableDuration("1:30:00.5")).toBe(true);
    expect(isReadableDuration("300")).toBe(true);
    expect(isReadableDuration(300)).toBe(true);
    expect(isReadableDuration({ hours: 0, minutes: 5, seconds: 0 })).toBe(true);
    expect(isReadableDuration({ minutes: 5 })).toBe(true);
  });

  it("refuses what HA does not read", () => {
    expect(isReadableDuration("5 min")).toBe(false);
    expect(isReadableDuration("0:")).toBe(false);
    expect(isReadableDuration("1:2:3:4")).toBe(false);
    expect(isReadableDuration("")).toBe(false);
    expect(isReadableDuration(-5)).toBe(false);
    expect(isReadableDuration(Number.NaN)).toBe(false);
    expect(isReadableDuration({})).toBe(false);
    expect(isReadableDuration({ minutes: "five" })).toBe(false);
    expect(isReadableDuration({ weeks: 1 })).toBe(false);
    expect(isReadableDuration(true)).toBe(false);
    expect(isReadableDuration(["0:05:00"])).toBe(false);
  });
});

describe("a duration tile in the form", () => {
  const inputs: FormInput[] = [
    {
      key: "wait",
      selector: { kind: "duration", options: {} },
      field: FIELD_KIND.duration,
      isRequired: false,
      section: null,
    },
  ];
  const formFor = (wait: unknown) =>
    buildForm({ inputs, sections: [], values: { wait }, home: home() });

  it("warns about a value HA cannot read and blocks it", () => {
    const form = formFor("5 min");
    expect(form.fields[0]?.state).toBe(FIELD_STATE.wrong);
    expect(form.fields[0]?.problems).toEqual([{ code: VALUE_PROBLEM.notADuration }]);
    expect(form.blocked).toEqual(["wait"]);
  });

  it("lets a readable one through, a template too", () => {
    expect(formFor("0:05:00").blocked).toEqual([]);
    expect(formFor({ hours: 0, minutes: 5, seconds: 0 }).blocked).toEqual([]);
    expect(formFor("{{ states('input_number.x') }}").blocked).toEqual([]);
  });
});
