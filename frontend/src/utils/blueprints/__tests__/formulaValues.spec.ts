import { describe, expect, it } from "vitest";

import { FIELD_KIND, type FieldKind } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";

import {
  canBeFormula,
  endsRunWithoutHelper,
  formulaOf,
  formulaUseOf,
  typedFormulaValue,
} from "../formulaValues";

const ref = (key: string) => ({ "!input": key });

const ingredient = (key: string, field: FieldKind, extra: Partial<Ingredient> = {}) =>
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
    ingredient("bright", "number"),
    ingredient("limit", "number"),
    ingredient("both", "number"),
    ingredient("on_timeout", "boolean"),
    ingredient("message", "text"),
    ingredient("wait", "duration"),
    ingredient("held", "duration"),
    ingredient("pause", "duration", { bridges: [{ variable: "pause" }] }),
    ingredient("factor", "number", { bridges: [{ variable: "factor" }] }),
    ingredient("lamp", "thing"),
    ingredient("choice", "select"),
  ],
  flow: {
    triggers: [
      { trigger: "numeric_state", entity_id: "sensor.lux", below: ref("limit") },
      { trigger: "state", entity_id: "light.a", to: "on", for: ref("held") },
    ],
    conditions: [{ condition: "numeric_state", entity_id: "sensor.t", above: ref("both") }],
    actions: [
      {
        action: "light.turn_on",
        target: { entity_id: ref("lamp") },
        data: { brightness_pct: ref("bright"), effect: ref("choice") },
      },
      { action: "notify.x", data: { message: ref("message"), title: ref("both") } },
      { delay: ref("wait") },
      { wait_template: "{{ x }}", timeout: 5, continue_on_timeout: ref("on_timeout") },
    ],
  },
} as unknown as Recipe;

const own = (key: string) => recipe.ingredients.find((item) => item.key === key) as Ingredient;
const isOffered = (key: string) => canBeFormula({ recipe, ingredient: own(key) });

describe("where „Formel …“ is offered (0.18, Fund 161)", () => {
  it("goes in where every place takes one", () => {
    expect(isOffered("bright")).toBe(true);
    expect(isOffered("message")).toBe(true);
    expect(isOffered("wait")).toBe(true);
    expect(isOffered("held")).toBe(true);
    expect(isOffered("factor")).toBe(true);
  });

  it("does not where one place refuses it", () => {
    expect(isOffered("limit")).toBe(false);
    expect(isOffered("both")).toBe(false);
    expect(isOffered("on_timeout")).toBe(false);
  });

  it("does not for a duration a formula of the blueprint reads: it may ask for its minutes", () => {
    expect(isOffered("pause")).toBe(false);
  });

  it("does not for things and choices", () => {
    expect(isOffered("lamp")).toBe(false);
    expect(isOffered("choice")).toBe(false);
  });
});

describe("the run ends while the helper of a value is out", () => {
  const endsRun = (key: string, of: Recipe = recipe) =>
    endsRunWithoutHelper({
      recipe: of,
      ingredient: of.ingredients.find((item) => item.key === key) as Ingredient,
    });

  it("for a number an action sends, also through a variable of the blueprint", () => {
    expect(endsRun("bright")).toBe(true);
    expect(endsRun("factor")).toBe(true);
  });

  it("not where the helper stands as an entity ID, for a text, or where none goes", () => {
    expect(endsRun("limit")).toBe(false);
    expect(endsRun("message")).toBe(false);
    expect(endsRun("both")).toBe(false);
  });

  it("not where only a trigger reads the formula", () => {
    const early = {
      ingredients: [ingredient("seconds", "number")],
      flow: {
        triggers: [
          { trigger: "state", entity_id: "light.a", to: "on", for: { seconds: ref("seconds") } },
        ],
        actions: [],
      },
    } as unknown as Recipe;

    expect(endsRun("seconds", early)).toBe(false);
  });
});

describe("formulaOf", () => {
  it("is the text as it is written", () => {
    const value = "{{ states('sensor.t')|float  + 2 }}\n";

    expect(formulaOf({ field: FIELD_KIND.number, value })).toBe(value);
    expect(formulaOf({ field: FIELD_KIND.text, value: "Es sind {{ 1 }} Grad" })).toBe(
      "Es sind {{ 1 }} Grad",
    );
    expect(
      formulaOf({ field: FIELD_KIND.duration, value: "{% if a %}5{% endif %}" }),
    ).not.toBeNull();
  });

  it("leaves a helper and „Je nachdem“ to their own look", () => {
    const helper = "{{ states('input_number.t') | float }}";
    const conditional = "{{ 19 if is_state('sun.sun', 'below_horizon') else 21 }}";

    expect(formulaOf({ field: FIELD_KIND.number, value: helper })).toBeNull();
    // Whether this one is "Je nachdem" is up to HomeAce's own shape; as any other formula it shows
    expect(formulaOf({ field: FIELD_KIND.number, value: conditional })).toBe(conditional);
  });

  it("shows what the field would hide, and nothing for a fixed value", () => {
    expect(formulaOf({ field: FIELD_KIND.number, value: "abc" })).toBe("abc");
    expect(formulaOf({ field: FIELD_KIND.boolean, value: "yes" })).toBe("yes");
    expect(formulaOf({ field: FIELD_KIND.time, value: "sensor.sunrise_x" })).toBe(
      "sensor.sunrise_x",
    );
    expect(formulaOf({ field: FIELD_KIND.time, value: "gleich" })).toBe("gleich");
    expect(formulaOf({ field: FIELD_KIND.number, value: "25" })).toBeNull();
    expect(formulaOf({ field: FIELD_KIND.number, value: 25 })).toBeNull();
    expect(formulaOf({ field: FIELD_KIND.time, value: "07:00:00" })).toBeNull();
    expect(formulaOf({ field: FIELD_KIND.duration, value: "5 min" })).toBeNull();
    expect(formulaOf({ field: FIELD_KIND.text, value: "abc" })).toBeNull();
    expect(formulaOf({ field: FIELD_KIND.thing, value: "{{ x }}" })).toBeNull();
  });
});

describe("typedFormulaValue", () => {
  it("keeps a formula as typed", () => {
    expect(typedFormulaValue({ field: FIELD_KIND.number, text: " {{ 1 }}\n" })).toBe(" {{ 1 }}\n");
  });

  it("makes a plain number or yes/no the value it stands for", () => {
    expect(typedFormulaValue({ field: FIELD_KIND.number, text: "21,5" })).toBe(21.5);
    expect(typedFormulaValue({ field: FIELD_KIND.boolean, text: "true" })).toBe(true);
    expect(typedFormulaValue({ field: FIELD_KIND.boolean, text: "false" })).toBe(false);
    expect(typedFormulaValue({ field: FIELD_KIND.text, text: "21" })).toBe("21");
    expect(typedFormulaValue({ field: FIELD_KIND.number, text: "  " })).toBeUndefined();
  });
});

describe("formulaUseOf", () => {
  const useOf = (key: string) => formulaUseOf({ recipe, ingredient: own(key) });

  it("tells a step from a trigger, and what is worked out before the first step", () => {
    expect(useOf("bright")).toMatchObject({ isSent: true, isNumberOnly: true, isBeforeRun: false });
    expect(useOf("held")).toMatchObject({ isSent: false });
    expect(useOf("factor")).toMatchObject({ isSent: true, isBeforeRun: true });
  });

  it("knows that a text takes the word of an entity that is out", () => {
    expect(useOf("message")).toMatchObject({ isNumberOnly: false, isWordRefused: false });
    expect(useOf("on_timeout")).toMatchObject({ isNumberOnly: false, isWordRefused: true });
  });
});
