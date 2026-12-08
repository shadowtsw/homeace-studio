import { describe, expect, it } from "vitest";

import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe";

import { ingredientLines, namedFlow } from "../recipeVersionLines";

const recipe = ({
  ingredients,
  flow = {},
}: {
  ingredients: Partial<Ingredient>[];
  flow?: Record<string, unknown>;
}): Recipe => ({ ingredients, flow }) as unknown as Recipe;

describe("recipe version lines", () => {
  it("shows each input place by its ingredient's name", () => {
    const flow = namedFlow(
      recipe({
        ingredients: [{ key: "door", name: "Tür" }],
        flow: {
          triggers: [{ trigger: "state", entity_id: { "!input": "door" } }],
          actions: [{ action: "light.turn_on", target: { entity_id: { "!input": "lamp" } } }],
        },
      }),
    );

    expect(flow).toEqual({
      triggers: [{ trigger: "state", entity_id: "Tür" }],
      actions: [{ action: "light.turn_on", target: { entity_id: "lamp" } }],
    });
  });

  it("lists the recipe ingredient by ingredient, keyed by the input key", () => {
    const lines = ingredientLines(
      recipe({
        ingredients: [
          { key: "door", name: "Tür", role: INGREDIENT_ROLE.required },
          { key: "delay", name: "", role: INGREDIENT_ROLE.optional, default: 5 },
        ],
      }),
      {
        words: {
          title: "Zutat",
          required: "Pflicht",
          optional: (fallback) => `Vorgabe ${fallback}`,
        },
        valueText: (value) => String(value),
      },
    );

    expect(lines.map((line) => [line.key, line.section, line.text])).toEqual([
      ["ingredient|door", "about", "Tür · Pflicht"],
      ["ingredient|delay", "about", "delay · Vorgabe 5"],
    ]);
  });
});
