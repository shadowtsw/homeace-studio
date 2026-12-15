import { describe, expect, it } from "vitest";

import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";

import { ingredientLines, namedFlow, placeNamesOf } from "../recipeVersionLines";

const recipe = ({
  ingredients,
  flow = {},
}: {
  ingredients: Partial<Ingredient>[];
  flow?: Record<string, unknown>;
}): Recipe => ({ ingredients, flow }) as unknown as Recipe;

describe("recipe version lines", () => {
  it("keeps a device block's device and entity in ID form, named by placeNamesOf", () => {
    const made = recipe({
      ingredients: [
        { key: "lamp_device", name: "Floor lamp (Gerät)" },
        { key: "lamp", name: "Floor lamp" },
      ],
      flow: {
        conditions: [
          {
            condition: "device",
            device_id: { "!input": "lamp_device" },
            domain: "light",
            entity_id: { "!input": "lamp" },
            type: "is_off",
          },
          { condition: "state", entity_id: { "!input": "lamp" }, state: "off" },
        ],
      },
    });

    expect(namedFlow(made).conditions).toEqual([
      {
        condition: "device",
        device_id: "homeace_input.lamp_device",
        domain: "light",
        entity_id: "homeace_input.lamp",
        type: "is_off",
      },
      { condition: "state", entity_id: "Floor lamp", state: "off" },
    ]);
    expect(placeNamesOf(made)).toEqual({
      "homeace_input.lamp_device": "Floor lamp (Gerät)",
      "homeace_input.lamp": "Floor lamp",
    });
  });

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
