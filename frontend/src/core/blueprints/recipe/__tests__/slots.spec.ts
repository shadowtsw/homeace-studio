// Copied from core/blueprints/recipe/__tests__/slots.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkAdopt } from "../adopt";
import { FIELD_KIND } from "../../import/blueprintFormat";
import { checkBlueprint } from "../../import/gate";
import {
  defaultSteps,
  dropUnused,
  ingredientsUsedBy,
  keysInUse,
  makeSlot,
  slotKeyOfStep,
  unmakeSlot,
} from "../ownEdit";
import { listOfSteps, withValues } from "../placeSteps";
import {
  blueprintTree,
  fillRecipe,
  INGREDIENT_ROLE,
  RECIPE_PROBLEM,
  recipeFromAutomation,
  recipeFromBlueprint,
  withThingsAsIngredients,
  type Recipe,
} from "../recipe";
import { valueAt } from "../../import/tree";

/** A remote with a branch per press, like the owner's SOMRIG automation (0.17-Fund 15). */
function remote() {
  const pressed = (press: string) => [
    {
      condition: "state",
      entity_id: "event.somrig_action",
      attribute: "event_type",
      state: press,
    },
  ];
  return {
    alias: "Lichtschalter",
    triggers: [{ trigger: "state", entity_id: "event.somrig_action" }],
    actions: [
      // oxlint-disable-next-line unicorn/no-thenable
      { if: pressed("1_short_release"), then: [{ action: "script.licht_hell" }] },
      {
        if: pressed("1_long_press"),
        // oxlint-disable-next-line unicorn/no-thenable
        then: [
          { action: "script.licht_dunkel" },
          { action: "light.turn_off", target: { entity_id: "light.desk" } },
        ],
      },
    ],
  };
}

function made() {
  return withThingsAsIngredients({
    recipe: recipeFromAutomation({ config: remote(), domain: "automation" }),
    nameOf: (thing) => String(thing.value),
  });
}

function slotOf(recipe: Recipe, key: string) {
  return recipe.ingredients.find((item) => item.key === key);
}

/** The recipe written as a blueprint and read back by the gate, as HA would get it. */
function throughGate(recipe: Recipe): Recipe {
  const checked = checkBlueprint({ tree: blueprintTree(recipe) });
  if (!checked.isOk) throw new Error(`refused: ${JSON.stringify(checked)}`);
  return recipeFromBlueprint(checked.blueprint);
}

describe("the steps of a place's value (Session 110, finding 1)", () => {
  const step = { action: "script.x" };

  it("keeps every entry that says something, also what HomeAce does not know", () => {
    expect(listOfSteps([step, "{{ a }} ", 3, [step]])).toEqual([step, "{{ a }} ", 3, [step]]);
    expect(listOfSteps("{{ a }}")).toEqual(["{{ a }}"]);
    expect(listOfSteps(step)).toEqual([step]);
  });

  it("leaves only empty entries out", () => {
    expect(listOfSteps([null, step, "", " \n", undefined])).toEqual([step]);
    for (const nothing of [undefined, null, "", []]) expect(listOfSteps(nothing)).toEqual([]);
  });
});

describe("makeSlot (B: empty)", () => {
  it("puts a place where the step stood, optional with HA's empty default", () => {
    const { recipe } = made();
    const change = makeSlot(recipe, {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "Taste 1 kurz",
    });
    if (!change.isOk) throw new Error(change.problem);
    expect(change.key).toBe("taste_1_kurz");
    expect(valueAt(change.recipe.flow, "actions.0.then")).toEqual([
      { sequence: { "!input": "taste_1_kurz" } },
    ]);
    expect(change.steps).toEqual([{ action: "script.licht_hell" }]);
    expect(slotOf(change.recipe, "taste_1_kurz")).toMatchObject({
      name: "Taste 1 kurz",
      selector: { kind: "action", options: {} },
      field: FIELD_KIND.slot,
      role: INGREDIENT_ROLE.optional,
      default: [],
    });
    // The recipe given stays as it was
    expect(valueAt(recipe.flow, "actions.0.then.0")).toEqual({ action: "script.licht_hell" });
  });

  it("goes through the gate and reads back as a place; HA's default leaves it empty", () => {
    const { recipe, values } = made();
    const change = makeSlot(recipe, {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "Taste 1 kurz",
    });
    if (!change.isOk) throw new Error(change.problem);
    const back = throughGate(change.recipe);
    expect(slotOf(back, "taste_1_kurz")?.field).toBe(FIELD_KIND.slot);
    expect(back.flow).toEqual(change.recipe.flow);
    const filled = fillRecipe({ recipe: change.recipe, values });
    expect(valueAt(filled.config, "actions.0.then")).toEqual([{ sequence: [] }]);
  });

  it("the automation switched over with its steps in the place runs as before", () => {
    const { recipe, values } = made();
    const change = makeSlot(recipe, {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "Taste 1 kurz",
    });
    if (!change.isOk) throw new Error(change.problem);
    const withSteps = { ...values, [change.key]: change.steps };
    expect(checkAdopt({ recipe: change.recipe, values: withSteps, config: remote() }).isSame).toBe(
      true,
    );
    // Left empty, it runs differently, and says so
    expect(checkAdopt({ recipe: change.recipe, values, config: remote() }).isSame).toBe(false);
  });

  it("takes every step of a branch at once", () => {
    const { recipe } = made();
    const change = makeSlot(recipe, {
      listPath: "actions.1.then",
      from: 0,
      count: 2,
      name: "Taste 1 lang",
    });
    if (!change.isOk) throw new Error(change.problem);
    expect(valueAt(change.recipe.flow, "actions.1.then")).toEqual([
      { sequence: { "!input": "taste_1_lang" } },
    ]);
    // The lamp only those steps used leaves with them
    const before = keysInUse(recipe);
    const cleaned = dropUnused(change.recipe, before);
    expect(cleaned.dropped.map((item) => item.key)).toEqual(["light_desk"]);
  });

  it("refuses a range outside the list and a place as a step", () => {
    const { recipe } = made();
    const outside = makeSlot(recipe, { listPath: "actions.0.then", from: 0, count: 2, name: "x" });
    expect(outside).toEqual({ isOk: false, problem: RECIPE_PROBLEM.noValue });
    const once = makeSlot(recipe, { listPath: "actions.0.then", from: 0, count: 1, name: "x" });
    if (!once.isOk) throw new Error(once.problem);
    const twice = makeSlot(once.recipe, {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "y",
    });
    expect(twice).toEqual({ isOk: false, problem: RECIPE_PROBLEM.noValue });
  });
});

describe("makeSlot (C: the steps as default)", () => {
  it("keeps the steps as the default: left empty, the automation runs them", () => {
    const { recipe, values } = made();
    const change = makeSlot(recipe, {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "Taste 1 kurz",
      keepSteps: true,
    });
    if (!change.isOk) throw new Error(change.problem);
    expect(slotOf(change.recipe, change.key)?.default).toEqual([{ action: "script.licht_hell" }]);
    expect(throughGate(change.recipe).ingredients.at(-1)?.default).toEqual([
      { action: "script.licht_hell" },
    ]);
    expect(checkAdopt({ recipe: change.recipe, values, config: remote() }).isSame).toBe(true);
  });

  it("is refused when the steps use an ingredient (HA reads none inside a default)", () => {
    const { recipe } = made();
    const steps = valueAt(recipe.flow, "actions.1.then") as unknown[];
    expect(ingredientsUsedBy(recipe, steps).map((item) => item.key)).toEqual(["light_desk"]);
    const change = makeSlot(recipe, {
      listPath: "actions.1.then",
      from: 0,
      count: 2,
      name: "Taste 1 lang",
      keepSteps: true,
    });
    expect(change).toEqual({ isOk: false, problem: RECIPE_PROBLEM.stepsUseIngredient });
  });
});

describe("makeSlot (A: an empty place added)", () => {
  it("adds an empty place at the end; the steps stay", () => {
    const { recipe } = made();
    const change = makeSlot(recipe, { listPath: "actions.0.then", from: 1, count: 0, name: "x" });
    if (!change.isOk) throw new Error(change.problem);
    expect(valueAt(change.recipe.flow, "actions.0.then")).toEqual([
      { action: "script.licht_hell" },
      { sequence: { "!input": "x" } },
    ]);
    expect(change.steps).toEqual([]);
  });

  it("writes a list not there yet (Sonst of a Wenn)", () => {
    const { recipe } = made();
    const change = makeSlot(recipe, { listPath: "actions.0.else", from: 0, count: 0, name: "x" });
    if (!change.isOk) throw new Error(change.problem);
    expect(valueAt(change.recipe.flow, "actions.0.else")).toEqual([
      { sequence: { "!input": "x" } },
    ]);
    expect(throughGate(change.recipe).flow).toEqual(change.recipe.flow);
  });

  it("next to a place that is a whole list, both become steps of their own", () => {
    const recipe: Recipe = {
      ...made().recipe,
      // oxlint-disable-next-line unicorn/no-thenable
      flow: { actions: [{ if: [], then: { "!input": "a" } }] },
      ingredients: [
        {
          key: "a",
          name: "A",
          description: "",
          selector: { kind: "action", options: {} },
          field: FIELD_KIND.slot,
          role: INGREDIENT_ROLE.optional,
          default: [],
          section: null,
        },
      ],
    };
    const change = makeSlot(recipe, { listPath: "actions.0.then", from: 1, count: 0, name: "b" });
    if (!change.isOk) throw new Error(change.problem);
    expect(valueAt(change.recipe.flow, "actions.0.then")).toEqual([
      { sequence: { "!input": "a" } },
      { sequence: { "!input": "b" } },
    ]);
  });
});

describe("unmakeSlot", () => {
  it("brings the default's steps back and the ingredient goes", () => {
    const { recipe } = made();
    const change = makeSlot(recipe, {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "Taste 1 kurz",
      keepSteps: true,
    });
    if (!change.isOk) throw new Error(change.problem);
    const back = unmakeSlot(change.recipe, { listPath: "actions.0.then", index: 0 });
    if (!back.isOk) throw new Error(back.problem);
    expect(back.recipe.flow).toEqual(recipe.flow);
    expect(back.recipe.ingredients).toEqual(recipe.ingredients);
    expect(back.steps).toEqual([{ action: "script.licht_hell" }]);
  });

  it("an empty default leaves nothing there", () => {
    const { recipe } = made();
    const change = makeSlot(recipe, { listPath: "actions.0.then", from: 1, count: 0, name: "x" });
    if (!change.isOk) throw new Error(change.problem);
    const back = unmakeSlot(change.recipe, { listPath: "actions.0.then", index: 1 });
    if (!back.isOk) throw new Error(back.problem);
    expect(back.recipe.flow).toEqual(recipe.flow);
    expect(back.steps).toEqual([]);
    expect(slotOf(back.recipe, "x")).toBeUndefined();
  });

  it("a place that is a whole list gives way to its steps; other steps are no place", () => {
    const recipe: Recipe = {
      ...made().recipe,
      // oxlint-disable-next-line unicorn/no-thenable
      flow: { actions: [{ if: [], then: { "!input": "a" } }, { action: "script.x" }] },
      ingredients: [
        {
          key: "a",
          name: "A",
          description: "",
          selector: { kind: "action", options: {} },
          field: FIELD_KIND.slot,
          role: INGREDIENT_ROLE.optional,
          default: { action: "script.y" },
          section: null,
        },
      ],
    };
    expect(defaultSteps(recipe.ingredients[0]!)).toEqual([{ action: "script.y" }]);
    // A formula as text is a condition to HA: it belongs to the default (Session 110, finding 1)
    const formula = "{{ is_state('sun.sun', 'above_horizon') }}\n";
    const night = { condition: "state", entity_id: "input_boolean.night", state: "off" };
    expect(defaultSteps({ ...recipe.ingredients[0]!, default: [formula, night] })).toEqual([
      formula,
      night,
    ]);
    expect(defaultSteps({ ...recipe.ingredients[0]!, default: formula })).toEqual([formula]);
    const back = unmakeSlot(recipe, { listPath: "actions.0.then", index: 0 });
    if (!back.isOk) throw new Error(back.problem);
    expect(valueAt(back.recipe.flow, "actions.0.then")).toEqual([{ action: "script.y" }]);
    expect(unmakeSlot(recipe, { listPath: "actions", index: 1 })).toEqual({
      isOk: false,
      problem: RECIPE_PROBLEM.noIngredient,
    });
  });

  it("knows both ways a place stands in a list", () => {
    const recipe = { ...made().recipe, ingredients: [] } as Recipe;
    const withSlot: Recipe = {
      ...recipe,
      ingredients: [
        {
          key: "a",
          name: "A",
          description: "",
          selector: { kind: "action", options: {} },
          field: FIELD_KIND.slot,
          role: INGREDIENT_ROLE.optional,
          default: [],
          section: null,
        },
      ],
    };
    expect(slotKeyOfStep(withSlot, { sequence: { "!input": "a" } })).toBe("a");
    expect(slotKeyOfStep(withSlot, { "!input": "a" })).toBe("a");
    expect(slotKeyOfStep(withSlot, { sequence: { "!input": "a" }, alias: "x" })).toBeNull();
    expect(slotKeyOfStep(recipe, { sequence: { "!input": "a" } })).toBeNull();
  });
});

describe("withValues", () => {
  it("fills every place with its value, or gives null when one has none", () => {
    const steps = [{ action: "light.turn_off", target: { entity_id: { "!input": "lamp" } } }];
    expect(withValues(steps, { lamp: "light.desk" })).toEqual([
      { action: "light.turn_off", target: { entity_id: "light.desk" } },
    ]);
    expect(withValues(steps, {})).toBeNull();
  });
});

describe("checkAdopt unpacks a sequence only where it runs the same", () => {
  const recipeOf = (config: Record<string, unknown>) =>
    recipeFromAutomation({ config, domain: "automation" });

  it("a sequence of steps counts like the steps in its place", () => {
    const steps = [{ action: "script.a" }, { action: "script.b" }];
    const recipe = recipeOf({ actions: [{ sequence: steps }] });
    expect(checkAdopt({ recipe, values: {}, config: { actions: steps } }).isSame).toBe(true);
  });

  it("not inside parallel, and not with variables of its own", () => {
    const steps = [{ action: "script.a" }, { action: "script.b" }];
    const parallel = recipeOf({ actions: [{ parallel: [{ sequence: steps }] }] });
    expect(
      checkAdopt({ recipe: parallel, values: {}, config: { actions: [{ parallel: steps }] } })
        .isSame,
    ).toBe(false);
    const variables = [{ variables: { x: 1 } }, { action: "script.a" }];
    const scoped = recipeOf({ actions: [{ sequence: variables }] });
    expect(checkAdopt({ recipe: scoped, values: {}, config: { actions: variables } }).isSame).toBe(
      false,
    );
  });
});
