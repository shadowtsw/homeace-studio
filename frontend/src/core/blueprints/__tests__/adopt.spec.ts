// Copied from core/blueprints/__tests__/adopt.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkAdopt } from "../adopt";
import { PLACE_MODE, openPlace } from "../ownEdit";
import { recipeFromAutomation, withThingsAsIngredients } from "../recipe";
import { terraceLight } from "./fixtures";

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
