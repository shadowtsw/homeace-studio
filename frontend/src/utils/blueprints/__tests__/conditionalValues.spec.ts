import { describe, expect, it } from "vitest";

import {
  SIMPLE_KIND,
  simpleFormula,
  type SimpleConditional,
} from "@/core/blueprints/form/conditional";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";

import {
  canBeConditional,
  demoNeeds,
  demoOfHome,
  isConditionOpen,
  newCondition,
  seedConditional,
  tryOutRow,
} from "../conditionalValues";

const ref = (key: string) => ({ "!input": key });

const ingredient = (key: string, field: string, extra: Partial<Ingredient> = {}) =>
  ({
    key,
    name: key,
    description: "",
    selector: { kind: field, options: {} },
    field,
    role: "optional",
    section: null,
    ...extra,
  }) as Ingredient;

const recipe = {
  ingredients: [
    ingredient("target", "number", { default: 21 }),
    ingredient("limit", "number"),
    ingredient("loud", "boolean", { default: false }),
    ingredient("wait", "duration"),
    ingredient("mode", "select"),
  ],
  flow: {
    triggers: [{ trigger: "numeric_state", entity_id: "sensor.lux", below: ref("limit") }],
    actions: [
      { action: "climate.set_temperature", data: { temperature: ref("target") } },
      { action: "notify.x", data: { message: "hi", data: { loud: ref("loud") } } },
      { delay: ref("wait") },
      { action: "select.select_option", data: { option: ref("mode") } },
    ],
  },
} as unknown as Recipe;

const find = (key: string) => recipe.ingredients.find((item) => item.key === key) as Ingredient;

describe("Je nachdem in the fill page", () => {
  it("is offered only where every place takes a formula", () => {
    expect(canBeConditional({ recipe, ingredient: find("target") })).toBe(true);
    expect(canBeConditional({ recipe, ingredient: find("loud") })).toBe(true);
    // A numeric_state limit takes no formula (probe15); durations wait for their probe
    expect(canBeConditional({ recipe, ingredient: find("limit") })).toBe(false);
    expect(canBeConditional({ recipe, ingredient: find("wait") })).toBe(false);
    expect(canBeConditional({ recipe, ingredient: find("mode") })).toBe(false);
  });

  it("starts from the fixed value as Sonst, with one row for the exception", () => {
    expect(seedConditional({ ingredient: find("target"), value: 19 })).toEqual({
      rows: [{ conditions: [{ kind: SIMPLE_KIND.presence, isSomeone: false }], value: "" }],
      otherwise: 19,
    });
    expect(seedConditional({ ingredient: find("target"), value: undefined }).otherwise).toBe(21);
    expect(
      seedConditional({
        ingredient: find("target"),
        value: "{{ states('input_number.x') | float(0) }}",
      }).otherwise,
    ).toBe(21);
    expect(seedConditional({ ingredient: find("loud"), value: undefined }).rows[0]?.value).toBe(
      true,
    );
  });

  it("opens rows HomeAce wrote again", () => {
    const rows: SimpleConditional = {
      rows: [{ conditions: [{ kind: SIMPLE_KIND.sun, isDown: true }], value: 19 }],
      otherwise: 21,
    };
    const written = simpleFormula(rows) as { template: string };
    expect(seedConditional({ ingredient: find("target"), value: written.template })).toEqual(rows);
  });

  it("knows what a sentence still lacks", () => {
    expect(isConditionOpen(newCondition(SIMPLE_KIND.presence))).toBe(false);
    expect(isConditionOpen(newCondition(SIMPLE_KIND.onOff))).toBe(true);
    expect(isConditionOpen(newCondition(SIMPLE_KIND.number, "sensor.t"))).toBe(true);
    expect(
      isConditionOpen({ kind: SIMPLE_KIND.number, entityId: "sensor.t", isAbove: true, limit: 3 }),
    ).toBe(false);
  });

  it("tries the rows with demo values from the home as it is", () => {
    const rows = [
      { conditions: [{ kind: SIMPLE_KIND.presence, isSomeone: false } as const] },
      {
        conditions: [
          { kind: SIMPLE_KIND.onOff, entityId: "input_boolean.guests", isOn: true } as const,
          { kind: SIMPLE_KIND.number, entityId: "sensor.t", isAbove: false, limit: 18 } as const,
        ],
      },
      { conditions: [{ kind: SIMPLE_KIND.time, from: "22:00", to: "06:00" } as const] },
    ];
    const states = {
      "zone.home": "2",
      "sun.sun": "below_horizon",
      "input_boolean.guests": "on",
      "sensor.t": "16.5",
    };
    const now = new Date(2026, 11, 8, 14, 30);
    const demo = demoOfHome({ states, now });

    expect(demo).toEqual({
      isSomeone: true,
      isSunDown: true,
      clock: "14:30",
      onOff: {},
      numbers: {},
    });
    expect(demoNeeds(rows)).toEqual({
      presence: true,
      sun: false,
      time: true,
      onOff: ["input_boolean.guests"],
      numbers: ["sensor.t"],
    });
    expect(tryOutRow({ rows, demo, states, now })).toBe(1);
    expect(tryOutRow({ rows, demo: { ...demo, isSomeone: false }, states, now })).toBe(0);
    expect(tryOutRow({ rows, demo: { ...demo, numbers: { "sensor.t": "20" } }, states, now })).toBe(
      -1,
    );
    expect(
      tryOutRow({
        rows,
        demo: { ...demo, onOff: { "input_boolean.guests": false }, clock: "23:15" },
        states,
        now,
      }),
    ).toBe(2);
  });
});
