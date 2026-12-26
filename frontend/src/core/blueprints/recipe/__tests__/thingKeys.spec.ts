// Copied from core/blueprints/recipe/__tests__/thingKeys.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { valueAt } from "../../import/tree";
import { recipeFromAutomation, withThingsAsIngredients } from "../recipe";

/** A pool pump named "Filter", read by a formula, and turned on. */
const pump = {
  alias: "Pool",
  triggers: [{ trigger: "time", at: "08:00:00" }],
  conditions: [{ condition: "template", value_template: "{{ is_state('switch.pump', 'off') }}" }],
  actions: [{ action: "switch.turn_on", target: { entity_id: "switch.pump" } }],
};

describe("things as ingredients: a name Jinja keeps for itself (review 16.12., finding 14)", () => {
  it("a thing named like a Jinja word read by a formula still becomes an ingredient (filter_2)", () => {
    const { recipe, values, skipped } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config: pump, domain: "automation" }),
      nameOf: () => "Filter",
    });

    expect(skipped).toEqual([]);
    expect(recipe.ingredients.map((item) => item.key)).toEqual(["filter_2"]);
    expect(values).toEqual({ filter_2: "switch.pump" });
    expect(recipe.ingredients[0]?.bridges?.[0]?.variable).toBe("filter_2");
    // The formula reads the variable, the action takes the ingredient
    expect(valueAt(recipe.flow, "conditions.0.value_template")).toBe(
      "{{ is_state(filter_2, 'off') }}",
    );
    expect(valueAt(recipe.flow, "actions.0.target.entity_id")).toEqual({ "!input": "filter_2" });
  });

  it("a thing only quoted outside {{ }} stays fixed and is named as skipped", () => {
    const config = {
      alias: "Comment",
      triggers: [{ trigger: "time", at: "08:00:00" }],
      actions: [
        { action: "switch.turn_on", target: { entity_id: "switch.pump" } },
        { action: "notify.notify", data: { message: "{# 'switch.pump' #}{{ 1 }}" } },
      ],
    };
    const { recipe, skipped } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf: () => "Pumpe",
    });

    expect(skipped.map((thing) => thing.value)).toEqual(["switch.pump"]);
    expect(recipe.ingredients).toEqual([]);
  });
});
