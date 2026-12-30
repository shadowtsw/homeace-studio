// Copied from core/blueprints/recipe/__tests__/adopt.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkAdopt } from "../adopt";
import { PLACE_MODE, openPlace } from "../ownEdit";
import { recipeFromAutomation, withThingsAsIngredients } from "../recipe";
import { terraceLight } from "../../__tests__/fixtures";

function terraceRecipe() {
  const plain = recipeFromAutomation({ config: terraceLight(), domain: "automation" });
  return withThingsAsIngredients({ recipe: plain, nameOf: (thing) => String(thing.value) });
}

describe("checkAdopt", () => {
  it("runs the same with the values the automation had", () => {
    const { recipe, values } = terraceRecipe();
    expect(checkAdopt({ recipe, values, config: terraceLight() })).toEqual({
      isSame: true,
      missing: [],
    });
  });

  it("names a missing required value", () => {
    const { recipe } = terraceRecipe();
    const result = checkAdopt({ recipe, values: {}, config: terraceLight() });
    expect(result.isSame).toBe(false);
    expect(result.missing.length).toBeGreaterThan(0);
  });

  describe("an entity in a formula reads it through a bridge (R36-3)", () => {
    const withFormula = (quote = "'", below = -20) => ({
      alias: "Flur",
      triggers: [{ trigger: "state", entity_id: "binary_sensor.hall_motion", to: "on" }],
      conditions: [
        {
          condition: "template",
          value_template: `{{ states(${quote}sensor.outside_temperature${quote}) | float(0) > ${below} }}`,
        },
      ],
      actions: [
        { action: "light.turn_on", target: { entity_id: "light.hall" } },
        {
          action: "notify.notify",
          data: { message: `{{ states(${quote}sensor.outside_temperature${quote}) }} Grad` },
        },
      ],
    });
    const made = () =>
      withThingsAsIngredients({
        recipe: recipeFromAutomation({ config: withFormula(), domain: "automation" }),
        nameOf: (thing) => String(thing.value),
      });

    it("the bridge itself is no difference: it runs the same", () => {
      const { recipe, values } = made();
      expect(recipe.ingredients.some((item) => (item.bridges ?? []).length > 0)).toBe(true);
      expect(checkAdopt({ recipe, values, config: withFormula() }).isSame).toBe(true);
    });

    it("double quotes in the automation count the same as single ones", () => {
      const { recipe, values } = made();
      expect(checkAdopt({ recipe, values, config: withFormula('"') }).isSame).toBe(true);
    });

    it("a real difference in the formula still warns", () => {
      const { recipe, values } = made();
      expect(checkAdopt({ recipe, values, config: withFormula("'", -10) }).isSame).toBe(false);
    });

    it("another entity as the value still warns", () => {
      const { recipe, values } = made();
      const key = recipe.ingredients.find((item) => (item.bridges ?? []).length > 0)?.key ?? "";
      expect(
        checkAdopt({ recipe, values: { ...values, [key]: "sensor.garden" }, config: withFormula() })
          .isSame,
      ).toBe(false);
    });
  });

  it("says when another default would change what it does", () => {
    const made = terraceRecipe();
    const change = openPlace(made.recipe, {
      paths: ["actions.1.delay"],
      name: "Nachlauf",
      selector: { kind: "duration", options: {} },
      mode: PLACE_MODE.optional,
    });
    if (!change.isOk) throw new Error(change.problem);
    expect(
      checkAdopt({ recipe: change.recipe, values: made.values, config: terraceLight() }).isSame,
    ).toBe(true);
    expect(
      checkAdopt({
        recipe: change.recipe,
        values: { ...made.values, nachlauf: "00:01:00" },
        config: terraceLight(),
      }).isSame,
    ).toBe(false);
  });
});

describe("the order of variables (0.18, Fund 177)", () => {
  const flow = { triggers: [], conditions: [], actions: [] };
  const recipe = recipeFromAutomation({
    config: { alias: "Order", variables: { base: 20, next: "{{ base + 1 }}" }, ...flow },
    domain: "automation",
  });

  it("runs the same only while the variables stand in the same order", () => {
    const variables = { next: "{{ base + 1 }}", base: 20 };
    const same = { alias: "x", ...recipe.flow };
    expect(checkAdopt({ recipe, values: {}, config: same }).isSame).toBe(true);
    expect(checkAdopt({ recipe, values: {}, config: { ...same, variables } }).isSame).toBe(false);
  });

  it("the order of every other mapping does not count", () => {
    const config = { actions: [], conditions: [], triggers: [], ...recipe.flow };
    expect(checkAdopt({ recipe, values: {}, config }).isSame).toBe(true);
  });

  it("several entities of formulas behind one another are no difference", () => {
    const config = {
      alias: "Two",
      triggers: [],
      conditions: [],
      variables: { base: 20 },
      actions: [
        { delay: "{{ states('sensor.first') }}" },
        { delay: "{{ states('sensor.second') }}" },
      ],
    };
    const made = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf: (thing) => String(thing.value),
    });
    expect(made.recipe.ingredients).toHaveLength(2);
    expect(checkAdopt({ ...made, config }).isSame).toBe(true);
  });
});
