import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlockChip, DisplayBlock } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";
import { triggerIdOptions } from "@/utils/flow/triggerIdChoices";

import { placesIn, recipeDisplayFlow } from "../recipeFlow";

const texts = {
  titles: { state: "Zustand ändert sich", trigger: "Ausgelöst durch" },
  labels: { to: "zu", id: "ID" },
  choices: {},
  variants: {},
  entity: "Entität",
  triggerIds: {
    quoted: (text: string) => `„${text}“`,
    none: (id: string) => `Kein Auslöser hat die ID „${id}“`,
    follow: (count: number) => `${count} ziehen mit`,
    usedBy: (count: number) => `von ${count} benutzt`,
    formulaKeeps: (ids: string[]) => `Formel behält ${ids.join(", ")}`,
    inDefaults: (places: string[]) => `Vorgabe von ${places.join(", ")}`,
  },
} as unknown as FlowTexts;

const ingredient = (key: string, name: string): Ingredient => ({
  key,
  name,
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: "required",
  section: null,
});

/** A blueprint whose motion sensor is an ingredient, one trigger's ID too. */
const recipe: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Flurlicht",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [
    ingredient("motion", "Bewegungsmelder"),
    ingredient("trigger_id", "Auslöser-ID"),
    ingredient("other_id", "Andere ID"),
  ],
  flow: {
    triggers: [
      { trigger: "state", entity_id: inputRef("motion"), to: "on", id: "an" },
      { trigger: "state", entity_id: inputRef("motion"), to: "off" },
      { trigger: "state", entity_id: inputRef("motion"), to: "off", id: inputRef("trigger_id") },
    ],
    conditions: [
      { condition: "trigger", id: ["an", inputRef("trigger_id")] },
      { condition: "trigger", id: inputRef("other_id") },
    ],
    actions: [],
  },
};

const display = () => recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });
const shown = (chips: BlockChip[]) =>
  chips.map(({ text, input, isMissing }) => ({ text, input, isMissing }));
/** What the flow view shows of the chips, the ID chips included (not the config behind them). */
const everything = (blocks: DisplayBlock[]): string =>
  blocks
    .flatMap(({ chips, idChip }) => [...chips, ...(idChip ? [idChip] : [])])
    .map((chip) => `${chip.label ?? ""} ${chip.text}`)
    .join(" | ");

describe("trigger IDs in a blueprint's flow (0.17.0, G2)", () => {
  it("names the places in the triggers' sentences, never the marker", () => {
    const flow = display();

    // The same ingredient gives the third trigger its ID: the condition names that trigger
    expect(shown(flow.conditions[0]?.chips ?? [])).toEqual([
      {
        text: "„Zustand ändert sich Bewegungsmelder zu on“, „Zustand ändert sich Bewegungsmelder zu off“",
        input: undefined,
        isMissing: undefined,
      },
    ]);
    expect(everything([...flow.triggers, ...flow.conditions])).not.toContain("homeace_input");
    // The ingredient decides the IDs where the blueprint is used: only read here
    expect(flow.conditions[0]?.chips[0]?.edit).toBeUndefined();
  });

  it("shows an ID that is an ingredient as its place, and lists it among the places", () => {
    const flow = display();

    expect(flow.triggers[0]?.idChip).toMatchObject({ text: "„an“" });
    expect(flow.triggers[2]?.idChip).toMatchObject({ text: "Auslöser-ID", input: "trigger_id" });
    // An ID only an ingredient gives, which no trigger has: its place, not one in orange
    expect(flow.conditions[1]?.chips).toMatchObject([
      { text: "Andere ID", input: "other_id", isMissing: false },
    ]);
    expect(placesIn(flow).filter((place) => place.key.endsWith("_id"))).toEqual([
      { key: "trigger_id", blockId: "triggers.2" },
      { key: "other_id", blockId: "conditions.1" },
    ]);
  });

  it("counts and locks what the default of a place asks for, and names the place (Session 108, finding 4)", () => {
    const withPlace: Recipe = {
      ...recipe,
      ingredients: [
        ...recipe.ingredients,
        {
          ...ingredient("after", "Danach"),
          selector: { kind: "action", options: {} },
          field: "slot",
          role: "optional",
          default: [
            { condition: "trigger", id: "an" },
            { condition: "trigger", id: "1" },
          ],
        },
      ],
      flow: { ...recipe.flow, conditions: [{ condition: "trigger", id: "an" }] },
    };
    const flow = recipeDisplayFlow({ recipe: withPlace, entityNames: {}, catalog: null, texts });

    expect(flow.triggers[0]?.idChip?.edit).toMatchObject({
      note: "2 ziehen mit Vorgabe von Danach",
      keepNote: "von 2 benutzt",
    });
    // Its number is asked for in the default: it is picked as that, and gets no other ID
    const lines = triggerIdOptions({
      flow,
      texts: { has: (id) => `ID ${id}`, gets: (id) => `bekommt ${id}`, disabled: "aus" },
    });
    expect(lines.map(({ value, sub }) => ({ value, sub }))).toEqual([
      { value: "an", sub: "ID an" },
      { value: "1", sub: "ID 1" },
    ]);
  });

  it("offers the triggers by the ingredient's name, never the one whose ID is an ingredient", () => {
    const lines = triggerIdOptions({
      flow: display(),
      texts: { has: (id) => `ID ${id}`, gets: (id) => `bekommt ${id}`, disabled: "aus" },
    });

    expect(lines.map(({ value, label }) => ({ value, label }))).toEqual([
      { value: "an", label: "Zustand ändert sich Bewegungsmelder zu on" },
      { value: "Bewegungsmelder · off", label: "Zustand ändert sich Bewegungsmelder zu off" },
    ]);
  });
});
