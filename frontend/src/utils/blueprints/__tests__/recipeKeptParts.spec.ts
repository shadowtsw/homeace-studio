import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { markedFlow, placesIn, recipeDisplayFlow, unmarkedFlow } from "../recipeFlow";

const texts = {
  titles: {},
  labels: { enabled: "Aktiv, wenn", whole_data: "Daten" },
  choices: {},
  variants: {},
  entity: "Entität",
} as unknown as FlowTexts;

const ingredient = (key: string, name: string): Ingredient => ({
  key,
  name,
  description: "",
  selector: { kind: "object", options: {} },
  field: "text",
  role: "required",
  section: null,
});

/** A blueprint that takes all fields of an action, and whether a step runs, from its ingredients. */
const recipe: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Licht",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [ingredient("fields", "Alle Felder"), ingredient("party", "Auch bei Partys")],
  flow: {
    triggers: [],
    conditions: [],
    actions: [
      { action: "light.turn_on", data: inputRef("fields") },
      { delay: 5, enabled: inputRef("party") },
    ],
  },
};

const actions = () => recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts }).actions;

describe("an ingredient for a whole part or for `enabled` (0.17.0, G3)", () => {
  it("is a place named by it, and the block is only shown", () => {
    const [light, wait] = actions();

    expect(light?.readOnly).toBe("wholePart");
    expect(light?.chips).toMatchObject([
      { label: "Daten", text: "Alle Felder", input: "fields", whole: "data" },
    ]);
    expect(wait?.enabledChip).toMatchObject({ text: "Auch bei Partys", input: "party" });

    const flow = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });
    expect(placesIn(flow).map((place) => place.key)).toEqual(["fields", "party"]);
  });

  it('stays through "Deaktivieren" of the own blueprint\'s editor', () => {
    const config = applyFlowChange({
      config: markedFlow(recipe),
      change: { type: "toggle", listPath: ["actions"], index: 1 },
    });

    expect(unmarkedFlow(config)).toEqual(recipe.flow);
  });
});
