import { describe, expect, it } from "vitest";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { EntityOption } from "@/types/editor";

import { helperCandidatesFor, helperFitCountsFor } from "../fillCandidates";
import { helperIdOf, helperUseOf, helperValue, ingredientModes } from "../helperValues";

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
    ingredient("limit", "number"),
    ingredient("bright", "number"),
    ingredient("wake", "time"),
    ingredient("both", "number"),
    ingredient("bridged", "number", { bridges: [{ variable: "b" }] }),
    ingredient("early", "number", { bridges: [{ variable: "e", isTriggerVariable: true }] }),
    ingredient("loud", "boolean"),
    ingredient("unused", "number"),
    ingredient("wait", "duration"),
  ],
  flow: {
    triggers: [
      { trigger: "numeric_state", entity_id: "sensor.lux", below: ref("limit") },
      { trigger: "time", at: ref("wake") },
      { trigger: "state", entity_id: "light.a", to: "on", for: ref("wait") },
    ],
    conditions: [{ condition: "numeric_state", entity_id: "sensor.t", above: ref("both") }],
    actions: [
      { action: "light.turn_on", data: { brightness_pct: ref("bright") } },
      { action: "notify.x", data: { message: "hi", data: { loud: ref("loud") } } },
      { delay: ref("both") },
    ],
  },
} as unknown as Recipe;

const find = (key: string) => recipe.ingredients.find((item) => item.key === key) as Ingredient;

describe("ingredientModes", () => {
  it.each([
    ["limit", { fixed: true, helperEntity: true, formula: false }],
    ["bright", { fixed: true, helperEntity: false, formula: true }],
    ["wake", { fixed: true, helperEntity: true, formula: false }],
    // a helper's ID in the condition, a formula in the delay: neither works in both
    ["both", { fixed: true, helperEntity: false, formula: false }],
    ["bridged", { fixed: true, helperEntity: false, formula: true }],
    ["early", { fixed: true, helperEntity: false, formula: false }],
    ["unused", { fixed: true, helperEntity: false, formula: false }],
  ])("%s", (key, modes) => {
    expect(ingredientModes(recipe, key)).toEqual(modes);
  });
});

describe("helperUseOf", () => {
  it("takes the ID where the places do, a formula where they take one, else nothing", () => {
    expect(helperUseOf({ recipe, ingredient: find("limit") })).toEqual({
      domains: ["input_number", "number", "sensor"],
      as: "entity",
    });
    expect(helperUseOf({ recipe, ingredient: find("bright") })?.as).toBe("formula");
    expect(helperUseOf({ recipe, ingredient: find("wake") })).toEqual({
      domains: ["input_datetime"],
      as: "entity",
    });
    expect(helperUseOf({ recipe, ingredient: find("loud") })?.as).toBe("formula");
    expect(helperUseOf({ recipe, ingredient: find("both") })).toBeNull();
  });

  it("offers nothing for durations until the unit is probed", () => {
    expect(helperUseOf({ recipe, ingredient: find("wait") })).toBeNull();
  });
});

describe("helperValue and helperIdOf", () => {
  it.each([
    ["number", "entity", "input_number.limit", "input_number.limit"],
    ["number", "formula", "sensor.t", "{{ states('sensor.t') | float }}"],
    ["boolean", "formula", "input_boolean.quiet", "{{ is_state('input_boolean.quiet', 'on') }}"],
    ["text", "formula", "input_text.greeting", "{{ states('input_text.greeting') }}"],
    ["time", "entity", "input_datetime.wake", "input_datetime.wake"],
  ] as const)("%s as %s", (field, as, entityId, written) => {
    expect(helperValue({ field, entityId, as })).toBe(written);
    expect(helperIdOf({ field, value: written })).toBe(entityId);
  });

  it("still reads the number of a helper as it was written before 0.18, with 0 for an outage", () => {
    const before = "{{ states('sensor.t') | float(0) }}";

    expect(helperIdOf({ field: "number", value: before })).toBe("sensor.t");
    // As a text it is a formula of the user's own
    expect(helperIdOf({ field: "text", value: before })).toBeNull();
  });

  it("refuses what is no plain helper ID of a fitting kind", () => {
    expect(helperValue({ field: "number", entityId: "light.a", as: "entity" })).toBeNull();
    expect(helperValue({ field: "text", entityId: "input_text.a') }}{{ x", as: "formula" })).toBe(
      null,
    );
    expect(helperValue({ field: "color", entityId: "input_number.a", as: "entity" })).toBeNull();
  });

  it("reads back only what it writes", () => {
    expect(helperIdOf({ field: "number", value: 5 })).toBeNull();
    expect(helperIdOf({ field: "number", value: "{{ states('sensor.t') | int }}" })).toBeNull();
    expect(
      helperIdOf({ field: "number", value: "{{ states('sensor.t') | float(5) }}" }),
    ).toBeNull();
    expect(helperIdOf({ field: "text", value: "hello" })).toBeNull();
    expect(helperIdOf({ field: "boolean", value: "input_boolean.a" })).toBeNull();
  });
});

describe("helper candidates", () => {
  const entity = (entityId: string, extra: Partial<EntityOption> = {}) =>
    ({
      entityId,
      name: entityId,
      domain: entityId.split(".")[0],
      state: "21",
      unit: null,
      areaId: null,
      categoryPath: null,
      ...extra,
    }) as EntityOption;
  const entities = [
    entity("sensor.t", { unit: "°C", areaId: "living" }),
    entity("light.a", { areaId: "living" }),
    entity("input_number.limit", { areaId: "living", categoryPath: "Heizung" }),
  ];

  it("lists helpers of the kind, value helpers first, with what they hold", () => {
    const found = helperCandidatesFor({
      domains: ["input_number", "sensor"],
      entities,
      scope: { kind: "all" },
      search: "",
    });
    expect(found.here.map((row) => [row.id, row.state])).toEqual([
      ["input_number.limit", "21"],
      ["sensor.t", "21 °C"],
    ]);
    expect(found.others).toEqual([]);
  });

  it("counts them for the navigation", () => {
    const counts = helperFitCountsFor({ domains: ["input_number", "sensor"], entities });
    expect(counts.total).toBe(2);
    expect(counts.folder("Heizung")).toBe(1);
    expect(counts.area("living")).toBe(2);
  });
});
