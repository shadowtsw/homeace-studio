import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import type { DisplayBlock } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { fixedPlacesIn, selectorForEdit } from "../ownPlaces";
import {
  markOf,
  markedFlow,
  placesIn,
  recipeDisplayFlow,
  targetKeysOf,
  unmarkedFlow,
} from "../recipeFlow";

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

describe("an edited flow back to places", () => {
  it("turns every marker back into its place, so nothing changes without an edit", () => {
    expect(unmarkedFlow(markedFlow(recipe), targetKeysOf(recipe))).toEqual(recipe.flow);
  });

  it("keeps an entity in a target as it is, never makes the target a plain text", () => {
    const lamp: Recipe = {
      ...recipe,
      ingredients: [ingredient({ key: "lamp", name: "Lampe" })],
      flow: {
        triggers: [{ trigger: "state", entity_id: inputRef("lamp"), to: "off" }],
        actions: [{ action: "light.turn_on", target: { entity_id: inputRef("lamp") } }],
      },
    };
    expect(unmarkedFlow(markedFlow(lamp), targetKeysOf(lamp))).toEqual(lamp.flow);
  });

  it("makes a place of a marker the editor put somewhere new", () => {
    const flow = markedFlow(recipe);
    const actions = flow.actions as Record<string, unknown>[];
    actions.push({ action: "light.turn_off", target: markOf("light", { isTarget: true }) });
    actions.push({ delay: markOf("wait") });

    const back = unmarkedFlow(flow, targetKeysOf(recipe)).actions as unknown[];
    expect(back.slice(-2)).toEqual([
      { action: "light.turn_off", target: inputRef("light") },
      { delay: inputRef("wait") },
    ]);
  });
});

describe("fixed values of an own blueprint", () => {
  it("lists values the flow view edits, never places or formulas", () => {
    const withFixed: Recipe = {
      ...recipe,
      flow: {
        ...recipe.flow,
        actions: [...(recipe.flow.actions as unknown[]), { delay: "00:02:00" }],
      },
    };
    const display = recipeDisplayFlow({ recipe: withFixed, entityNames: {}, catalog: null, texts });
    const fixed = fixedPlacesIn(display);
    const paths = fixed.map((place) => place.path);
    expect(paths).toEqual(["actions.4.delay"]);
    expect(fixed[0]?.selector).toEqual({ kind: "duration", options: {} });
    expect(paths).not.toContain("triggers.0.entity_id");
    expect(paths).not.toContain("actions.1.delay");
    expect(paths.every((path) => !path.startsWith("conditions.0"))).toBe(true);
  });

  it("gives each editor HA's selector, none for rows and things", () => {
    const edit = (editor: unknown) => ({ path: ["x"], title: "x", editor }) as never;
    expect(selectorForEdit(edit({ type: "number", min: 0, max: 100, unit: "%" }))).toEqual({
      kind: "number",
      options: { mode: "box", min: 0, max: 100, unit_of_measurement: "%" },
    });
    expect(selectorForEdit(edit({ type: "choice", options: [] }))).toBeNull();
    expect(selectorForEdit(edit({ type: "entity" }))).toBeNull();
    expect(selectorForEdit(edit({ type: "duration" }))).toEqual({ kind: "duration", options: {} });
  });
});
