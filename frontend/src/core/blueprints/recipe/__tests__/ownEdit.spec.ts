// Copied from core/blueprints/recipe/__tests__/ownEdit.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkBlueprint } from "../../import/gate";
import {
  dropUnused,
  editIngredient,
  FIX_LOCK,
  fixLockOf,
  fixPlace,
  keysInUse,
  MOVE_REFUSAL,
  moveIngredient,
  moveRefusal,
  newThingIngredient,
  onlyUsedIn,
  openPlace,
  PLACE_MODE,
  placesOf,
  setRole,
} from "../ownEdit";
import {
  INGREDIENT_ROLE,
  readRecipeAsBlueprint,
  recipeFromAutomation,
  recipeFromBlueprint,
  type Recipe,
} from "../recipe";
import { valueAt } from "../../import/tree";
import { motionLight, terraceLight } from "../../__tests__/fixtures";

function motionRecipe(): Recipe {
  const result = checkBlueprint({ tree: motionLight() });
  if (!result.isOk) throw new Error("fixture refused");
  return recipeFromBlueprint(result.blueprint);
}

const ingredient = (recipe: Recipe, key: string) =>
  recipe.ingredients.find((item) => item.key === key);

describe("fixLockOf", () => {
  it("locks things, places for own steps and what a formula reads", () => {
    const recipe = motionRecipe();
    expect(fixLockOf(ingredient(recipe, "motion")!)).toBe(FIX_LOCK.thing);
    expect(fixLockOf(ingredient(recipe, "extra")!)).toBe(FIX_LOCK.slot);
    expect(fixLockOf(ingredient(recipe, "lux_limit")!)).toBe(FIX_LOCK.formula);
    expect(fixLockOf(ingredient(recipe, "wait")!)).toBeNull();
  });
});

describe("placesOf and keysInUse", () => {
  it("finds every place of an ingredient and what formulas read", () => {
    const recipe = motionRecipe();
    expect(placesOf(recipe, "motion")).toEqual([
      "triggers.0.entity_id",
      "actions.1.wait_for_trigger.0.entity_id",
    ]);
    expect([...keysInUse(recipe)].sort()).toEqual([
      "extra",
      "light",
      "lux_limit",
      "motion",
      "wait",
    ]);
  });
});

describe("openPlace", () => {
  it("makes a fixed value optional with its value as default", () => {
    const recipe = recipeFromAutomation({ config: terraceLight(), domain: "automation" });
    const change = openPlace(recipe, {
      paths: ["actions.0.data.brightness_pct"],
      name: "Helligkeit",
      selector: { kind: "number", options: { min: 0, max: 100 } },
      mode: PLACE_MODE.optional,
    });
    if (!change.isOk) throw new Error(change.problem);
    expect(ingredient(change.recipe, "helligkeit")).toMatchObject({
      role: INGREDIENT_ROLE.optional,
      default: 70,
      field: "number",
    });
    expect(valueAt(change.recipe.flow, "actions.0.data.brightness_pct")).toEqual({
      "!input": "helligkeit",
    });
    // the blueprint written from it reads back with the same input
    expect(readRecipeAsBlueprint(change.recipe).inputs.map((input) => input.key)).toEqual([
      "helligkeit",
    ]);
  });

  it("makes it required without default and answers the value it had", () => {
    const recipe = recipeFromAutomation({ config: terraceLight(), domain: "automation" });
    const change = openPlace(recipe, {
      paths: ["actions.1.delay"],
      name: "Nachlauf",
      selector: { kind: "duration", options: {} },
      mode: PLACE_MODE.required,
    });
    if (!change.isOk) throw new Error(change.problem);
    expect(ingredient(change.recipe, "nachlauf")).not.toHaveProperty("default");
    expect(change.value).toBe("00:05:00");
  });

  it("brings back the key an ingredient had before it was fixed", () => {
    const recipe = motionRecipe();
    const fixed = fixPlace(recipe, { key: "wait", value: 120 });
    if (!fixed.isOk) throw new Error(fixed.problem);
    const back = openPlace(fixed.recipe, {
      paths: ["actions.2.delay"],
      name: "Wait",
      key: "wait",
      selector: { kind: "number", options: { min: 0, max: 3600 } },
      mode: PLACE_MODE.optional,
    });
    if (!back.isOk) throw new Error(back.problem);
    expect(ingredient(back.recipe, "wait")?.default).toBe(120);
  });
});

describe("fixPlace", () => {
  it("writes the value into every place and refuses formulas", () => {
    const recipe = motionRecipe();
    const fixed = fixPlace(recipe, { key: "wait", value: 90 });
    if (!fixed.isOk) throw new Error(fixed.problem);
    expect(valueAt(fixed.recipe.flow, "actions.2.delay")).toBe(90);
    expect(ingredient(fixed.recipe, "wait")).toBeUndefined();
    expect(fixPlace(recipe, { key: "lux_limit", value: 5 }).isOk).toBe(false);
    expect(fixPlace(recipe, { key: "motion", value: "binary_sensor.x" }).isOk).toBe(false);
  });
});

describe("setRole and editIngredient", () => {
  it("drops the default for required and brings a fallback back for optional", () => {
    const recipe = motionRecipe();
    const required = setRole(recipe, { key: "wait", role: INGREDIENT_ROLE.required });
    expect(ingredient(required, "wait")).not.toHaveProperty("default");
    const optional = setRole(required, {
      key: "wait",
      role: INGREDIENT_ROLE.optional,
      fallback: 120,
    });
    expect(ingredient(optional, "wait")?.default).toBe(120);
    expect(ingredient(recipe, "wait")?.default).toBe(120);
  });

  it("changes name, words and the default of an optional one only", () => {
    const recipe = editIngredient(motionRecipe(), {
      key: "wait",
      name: "Nachlauf",
      description: "Sekunden",
      defaultValue: 60,
    });
    expect(ingredient(recipe, "wait")).toMatchObject({
      name: "Nachlauf",
      description: "Sekunden",
      default: 60,
    });
    const required = editIngredient(recipe, { key: "motion", defaultValue: "x" });
    expect(ingredient(required, "motion")).not.toHaveProperty("default");
  });
});

describe("dropUnused and onlyUsedIn", () => {
  it("names the ingredients that leave with a step and drops them after", () => {
    const recipe = motionRecipe();
    expect(onlyUsedIn(recipe, "actions.2").map((item) => item.key)).toEqual(["wait"]);
    expect(onlyUsedIn(recipe, "actions.0")).toEqual([]);

    const before = keysInUse(recipe);
    const flow = structuredClone(recipe.flow) as { actions: unknown[] };
    flow.actions.splice(2, 1);
    const { recipe: after, dropped } = dropUnused({ ...recipe, flow }, before);
    expect(dropped.map((item) => item.key)).toEqual(["wait"]);
    expect(after.sections[0]?.inputs).toEqual(["lux_limit"]);
  });

  it("keeps a formula's ingredient while the formula reads it", () => {
    const recipe = motionRecipe();
    expect(onlyUsedIn(recipe, "conditions.0").map((item) => item.key)).toEqual(["lux_limit"]);
  });
});

describe("newThingIngredient", () => {
  it("adds a required thing without a place", () => {
    const { recipe, key } = newThingIngredient(motionRecipe(), {
      name: "Lampe",
      selector: { kind: "target", options: { entity: [{ domain: "light" }] } },
    });
    expect(key).toBe("lampe");
    expect(ingredient(recipe, "lampe")).toMatchObject({ role: "required", field: "thing" });
  });
});

describe("moveIngredient (Fund 22)", () => {
  const keys = (recipe: Recipe) => recipe.ingredients.map((item) => item.key);
  const inputKeys = (recipe: Recipe) => readRecipeAsBlueprint(recipe).inputs.map((i) => i.key);

  it("puts an ingredient before or after another, the rest keeps its order", () => {
    const recipe = motionRecipe();
    expect(keys(recipe)).toEqual(["motion", "light", "wait", "lux_limit", "extra"]);
    const before = moveIngredient(recipe, { key: "light", target: "motion", side: "before" });
    expect(keys(before)).toEqual(["light", "motion", "wait", "lux_limit", "extra"]);
    const after = moveIngredient(recipe, { key: "motion", target: "light", side: "after" });
    expect(keys(after)).toEqual(["light", "motion", "wait", "lux_limit", "extra"]);
    const last = moveIngredient(recipe, { key: "motion", target: "extra", side: "after" });
    expect(keys(last)).toEqual(["light", "wait", "lux_limit", "extra", "motion"]);
  });

  it("leaves the given recipe as it was", () => {
    const recipe = motionRecipe();
    const before = JSON.stringify(recipe);
    moveIngredient(recipe, { key: "light", target: "motion", side: "before" });
    expect(JSON.stringify(recipe)).toBe(before);
  });

  it("writes the new order into the blueprint HA reads", () => {
    const moved = moveIngredient(motionRecipe(), {
      key: "light",
      target: "motion",
      side: "before",
    });
    expect(inputKeys(moved)).toEqual(["light", "motion", "wait", "lux_limit", "extra"]);
  });

  it("changes the order inside a section through the section's own list", () => {
    const moved = moveIngredient(motionRecipe(), {
      key: "lux_limit",
      target: "wait",
      side: "before",
    });
    expect(moved.sections[0]?.inputs).toEqual(["lux_limit", "wait"]);
    expect(readRecipeAsBlueprint(moved).sections[0]?.inputs).toEqual(["lux_limit", "wait"]);
    expect(inputKeys(moved)).toEqual(["motion", "light", "lux_limit", "wait", "extra"]);
  });

  it("refuses itself, unknown keys and another section, and answers the same recipe", () => {
    const recipe = motionRecipe();
    expect(moveRefusal(recipe, { key: "wait", target: "wait" })).toBe(MOVE_REFUSAL.self);
    expect(moveRefusal(recipe, { key: "wait", target: "nope" })).toBe(MOVE_REFUSAL.unknown);
    expect(moveRefusal(recipe, { key: "wait", target: "motion" })).toBe(MOVE_REFUSAL.section);
    expect(moveRefusal(recipe, { key: "motion", target: "light" })).toBeNull();
    expect(moveIngredient(recipe, { key: "wait", target: "motion", side: "before" })).toBe(recipe);
  });
});
