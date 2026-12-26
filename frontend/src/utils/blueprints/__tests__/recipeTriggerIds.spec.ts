import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlockChip, DisplayBlock } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";
import {
  triggerIdChanges,
  triggerIdOptions,
  type TriggerIdChoiceTexts,
} from "@/utils/flow/triggerIdChoices";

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
    ownStepsElsewhere: (places: string[]) => `Eigene in ${places.join(", ")} ziehen nicht mit`,
    ownAsks: (flows: string[], places: string[], id: string) =>
      `${flows.join(", ")} fragt in ${places.join(", ")} nach ${id}`,
    ownReads: (flows: string[], places: string[], id: string) =>
      `Formel von ${flows.join(", ")} in ${places.join(", ")} liest ${id}`,
    allNames: (flows: string[]) => (flows.length > 2 ? flows.join(", ") : ""),
  },
} as unknown as FlowTexts;

const choiceTexts: TriggerIdChoiceTexts = {
  has: (id) => `ID ${id}`,
  gets: (id) => `bekommt ${id}`,
  disabled: "aus",
  place: "wählt jeder selbst",
};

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
      texts: choiceTexts,
    });
    expect(lines.map(({ value, sub }) => ({ value, sub }))).toEqual([
      { value: "an", sub: "ID an" },
      { value: "1", sub: "ID 1" },
    ]);
  });

  it("says that own steps of automations in a place do not follow the ID (Session 109, gap 1)", () => {
    const flow = recipeDisplayFlow({
      recipe,
      entityNames: {},
      catalog: null,
      texts,
      ownStepsElsewhere: ["Danach", "Zum Schluss"],
    });

    // A trigger with an ID (rename, take away) and one without (give it one: its number goes)
    expect(flow.triggers[0]?.idChip?.edit?.note).toContain(
      "Eigene in Danach, Zum Schluss ziehen nicht mit",
    );
    expect(flow.triggers[1]?.addable.at(-1)?.note).toBe(
      "Eigene in Danach, Zum Schluss ziehen nicht mit",
    );
    // Without automations on it, or places of that kind, nothing to say
    const alone = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });
    expect(alone.triggers[1]?.addable.at(-1)?.note).toBeUndefined();
  });

  it("names the automations whose own steps ask for the ID, and nothing when none does (Session 140)", () => {
    const ask = (flow: string, ids: string[], readsAny = false) => ({
      flow,
      place: "Danach",
      ids,
      readsAny,
    });
    const flowWith = (ownAsks: ReturnType<typeof ask>[]) =>
      recipeDisplayFlow({
        recipe,
        entityNames: {},
        catalog: null,
        texts,
        ownStepsElsewhere: ["Danach"],
        ownAsks,
      });

    // Known that nobody asks: the general sentence goes, the flow's own condition stays
    const nobody = flowWith([ask("Heizung Bad", ["zu"])]);
    expect(nobody.triggers[0]?.idChip?.edit?.note).toBe("1 ziehen mit");
    // One asks for "an", another reads some ID in a formula; the number "1" of the second trigger
    const flow = flowWith([ask("Heizung Bad", ["an", "1"]), ask("Heizung Flur", [], true)]);
    expect(flow.triggers[0]?.idChip?.edit?.note).toBe(
      "1 ziehen mit Heizung Bad fragt in Danach nach an Formel von Heizung Flur in Danach liest an",
    );
    expect(flow.triggers[1]?.addable.at(-1)?.note).toContain("Heizung Bad fragt in Danach nach 1");
    // More than two: every name when pointing at the line
    const many = flowWith(["A", "B", "C"].map((name) => ask(name, ["an"])));
    expect(many.triggers[0]?.idChip?.edit?.noteTitle).toBe("A, B, C");
  });

  it("shows a place for own triggers grey with the reason, and gives it no ID (Session 110, finding 3)", () => {
    const more: Ingredient = {
      ...ingredient("more", "Weitere Auslöser"),
      selector: { kind: "trigger", options: {} },
      field: "slot",
      role: "optional",
      default: [],
    };
    const motion = { trigger: "state", entity_id: inputRef("motion"), to: "on" };
    const flowOf = (triggers: unknown, id: unknown) =>
      recipeDisplayFlow({
        recipe: {
          ...recipe,
          ingredients: [...recipe.ingredients, more],
          flow: { triggers, conditions: [{ condition: "trigger", id }], actions: [] },
        },
        entityNames: {},
        catalog: null,
        texts,
      });
    const given = "Bewegungsmelder · on";

    // One among others, and a place that is the whole list
    const flow = flowOf([inputRef("more"), motion], []);
    const [place, other, ...rest] = triggerIdOptions({ flow, texts: choiceTexts });
    expect(rest).toEqual([]);
    expect(place).toMatchObject({
      label: "Weitere Auslöser",
      sub: "wählt jeder selbst",
      isDisabled: true,
    });
    expect(other).toMatchObject({ value: given, sub: `bekommt ${given}`, isDisabled: false });
    expect(triggerIdOptions({ flow: flowOf(inputRef("more"), []), texts: choiceTexts })).toEqual([
      expect.objectContaining({ sub: "wählt jeder selbst", isDisabled: true }),
    ]);

    // Even asked for on purpose: nothing is written at the place
    const { changes } = triggerIdChanges({
      role: { kind: "condition" },
      value: [place!.value, "Weitere Auslöser", given],
      flow,
    });
    expect(changes).toEqual([{ type: "set", path: ["triggers", 1, "id"], value: given }]);

    // The number of its first trigger, asked for already (YAML), can still be taken away
    expect(
      triggerIdOptions({ flow: flowOf([inputRef("more"), motion], "0"), texts: choiceTexts })[0],
    ).toMatchObject({ value: "0", sub: "ID 0", isDisabled: false });
  });

  it("offers the triggers by the ingredient's name, never the one whose ID is an ingredient", () => {
    const lines = triggerIdOptions({
      flow: display(),
      texts: choiceTexts,
    });

    expect(lines.map(({ value, label }) => ({ value, label }))).toEqual([
      { value: "an", label: "Zustand ändert sich Bewegungsmelder zu on" },
      { value: "Bewegungsmelder · off", label: "Zustand ändert sich Bewegungsmelder zu off" },
    ]);
  });
});
