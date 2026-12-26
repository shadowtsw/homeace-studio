// Copied from core/blueprints/form/__tests__/durationValue.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "../../import/blueprintFormat";
import { buildForm, FIELD_STATE, VALUE_PROBLEM, type FormInput } from "../formModel";
import { durationSeconds, isReadableDuration } from "../durationValue";
import { home } from "../../__tests__/fixtures";

/** HA 2026.12.3 `cv.time_period`, asked in the container (Session 129, 20.12.2026). */
const READ_BY_HA: [unknown, number][] = [
  ["0:05:00", 300],
  ["00:05", 300], // two parts are hours:minutes
  ["+0:05", 300],
  [" 5 ", 5],
  [" 0:05", 300],
  ["1:2:3.5", 3723.5],
  ["1e2", 100],
  ["-0:30:00", -1800],
  ["-5", -5],
  ["300", 300],
  [300, 300],
  [1.5, 1.5],
  [{ hours: 0, minutes: 5, seconds: 0 }, 300],
  [{ minutes: "5" }, 300],
  [{ minutes: -5 }, -300],
  [{ seconds: 1, milliseconds: 500 }, 1.5],
  [{ days: 1 }, 86400],
];
const REFUSED_BY_HA: unknown[] = [
  "5 min",
  "0:",
  "1:2:3:4",
  "",
  "  ",
  {},
  { hours: "{{ 1 }}" },
  { weeks: 1 },
  { constructor: 1 },
  Number.NaN,
  true,
  null,
  ["0:05:00"],
];

describe("isReadableDuration", () => {
  it.each(READ_BY_HA)("reads %j like HA", (value, seconds) => {
    expect(isReadableDuration(value)).toBe(true);
    expect(durationSeconds(value)).toBeCloseTo(seconds, 6);
  });

  it.each(REFUSED_BY_HA)("refuses %j like HA", (value) => {
    expect(isReadableDuration(value)).toBe(false);
    expect(durationSeconds(value)).toBeNull();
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

  it("warns about a value HA cannot read, and only warns", () => {
    const form = formFor("5 min");
    expect(form.fields[0]?.state).toBe(FIELD_STATE.wrong);
    expect(form.fields[0]?.problems).toEqual([{ code: VALUE_PROBLEM.notADuration }]);
    expect(form.canCreate).toBe(true);
    // The footer "HA accepts it anyway" does not name it: HA refuses a duration it cannot read
    expect(form.wrong).toEqual([]);
  });

  it("says nothing about a readable one, a negative offset or a template", () => {
    for (const wait of ["0:05:00", "-0:30:00", { minutes: "5" }, "{{ states('input_number.x') }}"])
      expect(formFor(wait).fields[0]?.problems).toEqual([]);
  });
});
