// Copied from core/blueprints/form/__tests__/conditional.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  conditionalFormula,
  CONDITIONAL_PROBLEM,
  readSimpleConditional,
  SIMPLE_KIND,
  simpleFormula,
  toConditional,
  tryOutConditional,
  type SimpleConditional,
} from "../conditional";

/** The owner's heating: nobody home 17, at night 19, else 21 (D1, Planung 01.12.). */
const heating: SimpleConditional = {
  rows: [
    { conditions: [{ kind: SIMPLE_KIND.presence, isSomeone: false }], value: 17 },
    { conditions: [{ kind: SIMPLE_KIND.sun, isDown: true }], value: 19 },
  ],
  otherwise: 21,
};

const clockAt = (hours: number, minutes = 0) => ({
  epochMs: Date.UTC(2026, 11, 8, hours, minutes),
  weekday: "tue" as const,
  secondsOfDay: hours * 3600 + minutes * 60,
});

describe("Je nachdem: the dialog's rows", () => {
  it("writes the five kinds as one formula", () => {
    const all: SimpleConditional = {
      rows: [
        {
          conditions: [
            { kind: SIMPLE_KIND.presence, isSomeone: true },
            { kind: SIMPLE_KIND.onOff, entityId: "input_boolean.guests", isOn: true },
          ],
          value: "Gäste",
        },
        {
          conditions: [
            { kind: SIMPLE_KIND.number, entityId: "sensor.outside", isAbove: false, limit: 5.5 },
          ],
          value: "kalt",
        },
        { conditions: [{ kind: SIMPLE_KIND.time, from: "22:00", to: "06:00" }], value: "Nacht" },
        { conditions: [{ kind: SIMPLE_KIND.time, from: "08:00", to: "12:30" }], value: "Morgen" },
      ],
      otherwise: "Tag",
    };

    expect(simpleFormula(all)).toEqual({
      isOk: true,
      template:
        "{{ 'Gäste' if (states('zone.home') | float(0) > 0) and " +
        "(is_state('input_boolean.guests', 'on')) else " +
        "('kalt' if (states('sensor.outside') | float(0) < 5.5) else " +
        "('Nacht' if (now().strftime('%H:%M:%S') >= '22:00:00' or " +
        "now().strftime('%H:%M:%S') < '06:00:00') else " +
        "('Morgen' if (now().strftime('%H:%M:%S') >= '08:00:00' and " +
        "now().strftime('%H:%M:%S') < '12:30:00') else 'Tag'))) }}",
    });
    expect(readSimpleConditional((simpleFormula(all) as { template: string }).template)).toEqual(
      all,
    );
  });

  it("reads its own formula back as rows", () => {
    const written = simpleFormula(heating);
    expect(written).toEqual({
      isOk: true,
      template:
        "{{ 17 if (states('zone.home') | float(0) < 1) else " +
        "(19 if (is_state('sun.sun', 'below_horizon')) else 21) }}",
    });
    expect(readSimpleConditional((written as { template: string }).template)).toEqual(heating);
  });

  it("keeps texts with quotes, brackets and the words of the formula", () => {
    const tricky: SimpleConditional = {
      rows: [
        {
          conditions: [{ kind: SIMPLE_KIND.sun, isDown: false }],
          value: "it's (on) if else and \\ \n",
        },
        { conditions: [], value: true },
      ],
      otherwise: false,
    };
    const written = simpleFormula(tricky) as { template: string };
    expect(readSimpleConditional(written.template)).toEqual(tricky);
  });

  it("leaves every other formula alone", () => {
    const own = (simpleFormula(heating) as { template: string }).template;
    expect(readSimpleConditional(own.replace("below_horizon", "dawn"))).toBeNull();
    expect(readSimpleConditional(own.replace("float(0)", "int(0)"))).toBeNull();
    expect(readSimpleConditional(own.replace("{{ ", "{{"))).toBeNull();
    expect(readSimpleConditional(own.replace("19", "019"))).toBeNull();
    expect(readSimpleConditional("{{ states('input_number.x') | float(0) }}")).toBeNull();
    expect(readSimpleConditional("{{ 1 if is_state('light.a', 'on') else 2 }}")).toBeNull();
    expect(readSimpleConditional("{{ 1 if (is_state('light.a', 'dim')) else 2 }}")).toBeNull();
    expect(readSimpleConditional("{{ 21 }}")).toBeNull();
    expect(readSimpleConditional(21)).toBeNull();
    const many = simpleFormula({
      rows: Array.from({ length: 51 }, (_, index) => ({ conditions: [], value: index })),
      otherwise: 0,
    }) as { template: string };
    expect(readSimpleConditional(many.template)).toBeNull();
  });

  it("writes only fixed times of day", () => {
    expect(
      conditionalFormula({
        rows: [
          {
            conditions: [{ condition: "time", after: "22:00", before: "6:00" }],
            value: { fixed: 1 },
          },
        ],
        otherwise: { fixed: 0 },
      }),
    ).toEqual({ isOk: false, problem: CONDITIONAL_PROBLEM.unsupportedCondition, row: 0 });
    expect(
      conditionalFormula({
        rows: [
          {
            conditions: [{ condition: "time", after: "22:00", before: "06:00", weekday: ["sat"] }],
            value: { fixed: 1 },
          },
        ],
        otherwise: { fixed: 0 },
      }).isOk,
    ).toBe(false);
  });

  it("tries the rows out like HA would, the first that fits wins", () => {
    const conditional = toConditional(heating);
    const states = (people: number, sun: string) => ({
      "zone.home": { state: String(people) },
      "sun.sun": { state: sun },
    });

    expect(tryOutConditional({ conditional, states: states(0, "below_horizon") }).row).toBe(0);
    expect(tryOutConditional({ conditional, states: states(2, "below_horizon") }).row).toBe(1);
    expect(tryOutConditional({ conditional, states: states(1, "above_horizon") }).row).toBe(-1);
  });

  it("tries a span over midnight with the clock", () => {
    const conditional = toConditional({
      rows: [{ conditions: [{ kind: SIMPLE_KIND.time, from: "22:00", to: "06:00" }], value: 5 }],
      otherwise: 2,
    });
    const at = (hours: number) =>
      tryOutConditional({ conditional, states: {}, clock: clockAt(hours) });

    expect(at(23).row).toBe(0);
    expect(at(3).row).toBe(0);
    expect(at(6).row).toBe(-1);
    expect(at(12).questions).toEqual([]);
  });
});
