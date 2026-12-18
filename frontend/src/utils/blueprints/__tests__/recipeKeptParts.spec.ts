import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import type { EditorCatalog } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { fixedPlacesIn } from "../ownPlaces";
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
  it("is a place named by it, and the rest of the block stays to be changed", () => {
    const [light, wait] = actions();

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

describe("a message to a target that is a formula (review of Session 110, finding 2)", () => {
  const data = { message: null, title: "Hallo" };
  const catalog: EditorCatalog = {
    triggers: {},
    conditions: {},
    actions: {
      "notify.send_message": {
        name: "Nachricht senden",
        description: null,
        target: { entity: [{ domain: ["notify"] }] },
        fields: {
          message: {
            name: "Nachricht",
            description: null,
            required: true,
            selector: { text: {} },
          },
          title: { name: "Titel", description: null, required: false, selector: { text: {} } },
        },
      },
    },
  };
  const withMessage = (more: object): Recipe => ({
    ...recipe,
    ingredients: [],
    flow: { ...recipe.flow, actions: [{ action: "notify.send_message", ...more }] },
  });
  const blockOf = (more: object) => {
    const flow = recipeDisplayFlow({
      recipe: withMessage(more),
      entityNames: {},
      catalog,
      texts,
    });
    return { flow, block: flow.actions[0] };
  };

  // Before: "Nachricht" made fixed without a value had no field, and only "Verwerfen" helped
  it("the empty fixed message has a field, the title can become an ingredient", () => {
    const { flow, block } = blockOf({ target: "{{ ziele }}", data });
    const message = block?.chips.find((chip) => chip.edit?.path.at(-1) === "message");

    expect(message?.edit?.path).toEqual(["actions", 0, "data", "message"]);
    expect(
      fixedPlacesIn(flow)
        .map((place) => place.path)
        .sort(),
    ).toEqual(["actions.0.data.message", "actions.0.data.title"]);
    expect(block?.readOnly).toBeUndefined();
  });

  it("the fields as a formula: none of them is offered, the target is", () => {
    const { block } = blockOf({ target: { entity_id: "notify.mara" }, data: "{{ felder }}" });

    expect(block?.addable).toEqual([]);
    expect(block?.chips.map((chip) => chip.edit?.path.join("."))).toEqual([
      "actions.0.target.entity_id",
      undefined,
    ]);
  });
});
