// Copied from core/blueprints/recipe/__tests__/mode.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkAdopt } from "../adopt";
import {
  blueprintTree,
  fillRecipe,
  recipeFromAutomation,
  withThingsAsIngredients,
} from "../recipe";
import { terraceLight } from "../../__tests__/fixtures";

/**
 * The mode ("Wird sie erneut ausgelöst, während sie läuft") lives in the blueprint file: "Blueprint
 * daraus machen" takes it along, and the automation switched onto the blueprint runs with it.
 */
describe("the mode of an own blueprint", () => {
  const config = { ...terraceLight(), mode: "queued", max: 4, max_exceeded: "silent" };

  function made() {
    const plain = recipeFromAutomation({ config, domain: "automation" });
    return withThingsAsIngredients({ recipe: plain, nameOf: (thing) => String(thing.value) });
  }

  it("goes from the automation into the file", () => {
    const tree = blueprintTree(made().recipe);
    expect(tree.mode).toBe("queued");
    expect(tree.max).toBe(4);
    expect(tree.max_exceeded).toBe("silent");
  });

  it("is what the switched automation runs with", () => {
    const { recipe, values } = made();
    const filled = fillRecipe({ recipe, values });
    expect(filled.config?.mode).toBe("queued");
    expect(filled.config?.max).toBe(4);
    expect(checkAdopt({ recipe, values, config }).isSame).toBe(true);
  });

  it("makes a switch differ when the file has another one", () => {
    const { recipe, values } = made();
    const other = { ...recipe, flow: { ...recipe.flow, mode: "restart" } };
    expect(checkAdopt({ recipe: other, values, config }).isSame).toBe(false);
  });
});
