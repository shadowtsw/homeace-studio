import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import type { DisplayBlock } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { markedFlow, placesIn, recipeDisplayFlow } from "../recipeFlow";

const texts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value: unknown) => `${String(value)} %`,
  offset: { none: "keiner", before: (v: string) => `-${v}`, after: (v: string) => `+${v}` },
  behaviors: {},
  titles: { state: "Zustand", delay: "Warten", if: "Wenn", unknown: "Unbekannt" },
  labels: { to: "zu", for: "für", if: "wenn", thenBranch: "dann", else: "sonst" },
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
} as unknown as FlowTexts;

const ingredient = (over: Partial<Ingredient> & { key: string }): Ingredient => ({
  name: over.key,
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: "required",
  section: null,
  ...over,
});

const recipe: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Light on motion",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [
    ingredient({ key: "motion", name: "Bewegungsmelder" }),
    ingredient({ key: "light", name: "Licht", selector: { kind: "target", options: {} } }),
    ingredient({
      key: "wait",
      name: "Nachlaufzeit",
      field: "number",
      role: "optional",
      default: 120,
      selector: { kind: "number", options: {} },
    }),
    ingredient({
      key: "dark",
      name: "Dunkel ab",
      field: "number",
      role: "optional",
      default: 30,
      bridges: [{ variable: "dark_from" }],
    }),
    ingredient({
      key: "steps",
      name: "Eigene Schritte",
      field: "slot",
      role: "optional",
      default: [],
      selector: { kind: "action", options: {} },
    }),
  ],
  flow: {
    mode: "restart",
    triggers: [{ trigger: "state", entity_id: inputRef("motion"), to: "on" }],
    conditions: [
      { condition: "template", value_template: "{{ states('sensor.lux') | int < dark_from }}" },
    ],
    actions: [
      { action: "light.turn_on", target: inputRef("light") },
      { delay: inputRef("wait") },
      { choose: [], default: inputRef("steps") },
      inputRef("steps"),
    ],
  },
};

const show = (blocks: DisplayBlock[]): unknown[] =>
  blocks.map((block) => ({
    id: block.id,
    slot: block.slot,
    chips: block.chips.filter((c) => c.input || c.formula).map((c) => [c.text, c.input, c.formula]),
    branches: block.branches.map((branch) => show(branch.blocks)),
  }));

describe("a recipe's flow in the flow view", () => {
  it("replaces every place by a marker, a whole target by one that names entities", () => {
    const flow = markedFlow(recipe);
    expect(flow.triggers).toEqual([
      { trigger: "state", entity_id: "homeace_input.motion", to: "on" },
    ]);
    expect((flow.actions as unknown[])[0]).toEqual({
      action: "light.turn_on",
      target: { entity_id: "homeace_input.light" },
    });
    expect((flow.actions as unknown[])[3]).toEqual({ homeace_slot: "steps" });
    expect((flow.actions as unknown[])[2]).toEqual({
      choose: [],
      default: [{ homeace_slot: "steps" }],
    });
    // The recipe itself stays as it is
    expect((recipe.flow.actions as unknown[])[1]).toEqual({ delay: inputRef("wait") });
  });

  it("names places by the ingredient, formulas by what they read, slots as blocks", () => {
    const display = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });

    expect(show(display.triggers)).toEqual([
      {
        id: "triggers.0",
        slot: undefined,
        chips: [["Bewegungsmelder", "motion", undefined]],
        branches: [],
      },
    ]);
    expect(show(display.conditions)[0]).toMatchObject({
      chips: [[expect.any(String), undefined, ["dark"]]],
    });
    const actions = show(display.actions);
    expect(actions[0]).toMatchObject({ chips: [["Licht", "light", undefined]] });
    expect(actions[1]).toMatchObject({ chips: [["Nachlaufzeit", "wait", undefined]] });
    expect(actions[3]).toMatchObject({ slot: "steps", chips: [] });
    expect(display.actions[3]?.title).toBe("Eigene Schritte");
    expect(display.actions[3]?.isUnknown).toBe(false);
  });

  it("lists the places top to bottom", () => {
    const display = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });
    expect(placesIn(display).map((place) => place.key)).toEqual([
      "motion",
      "dark",
      "light",
      "wait",
      "steps",
      "steps",
    ]);
  });
});
