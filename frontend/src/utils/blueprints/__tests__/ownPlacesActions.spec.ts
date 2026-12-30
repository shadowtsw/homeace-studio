import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { CatalogField, EditorCatalog } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { fixedPlacesIn } from "../ownPlaces";
import { recipeDisplayFlow } from "../recipeFlow";

const texts = {
  labels: {},
  titles: {},
  choices: {},
  variants: { fixed: "Fester Wert", formula: "Helfer oder Formel" },
  behaviors: {},
  offset: { none: "", before: String, after: String },
  percent: String,
  entity: "Entität",
  locale: "de",
} as unknown as FlowTexts;

const field = (selector: Record<string, unknown>) =>
  ({ name: null, required: false, selector }) as unknown as CatalogField;
const catalog = {
  triggers: {},
  conditions: {},
  actions: {
    "x.do": {
      name: "Do",
      description: null,
      target: null,
      fields: {
        brightness: field({ number: { min: 0, max: 100, unit_of_measurement: "%" } }),
        message: field({ text: {} }),
        effect: field({ select: { options: ["a", "b"] } }),
        colors: field({ select: { options: ["a", "b"], multiple: true } }),
        flash: field({ boolean: {} }),
        transition: field({ duration: {} }),
        at: field({ time: {} }),
        day: field({ date: {} }),
        option: field({ state: {} }),
      },
    },
  },
} as unknown as EditorCatalog;

const DATA: Record<string, unknown> = {
  brightness: 40,
  message: "Hallo",
  effect: "a",
  colors: ["a"],
  flash: true,
  transition: "00:00:05",
  at: "07:00:00",
  day: "2026-01-01",
  option: "on",
  // Not known to HA's catalog: by its value
  other: 3,
};

const recipe = (data: Record<string, unknown>): Recipe => ({
  formatVersion: 1,
  domain: "automation",
  name: "Licht",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [
    {
      key: "limit",
      name: "Grenze",
      description: "",
      selector: { kind: "number", options: {} },
      field: "number",
      role: "required",
      section: null,
      bridges: [{ variable: "limit_value" }],
    },
  ],
  flow: { triggers: [], conditions: [], actions: [{ action: "x.do", data }] },
});

const shown = (data: Record<string, unknown>) =>
  recipeDisplayFlow({ recipe: recipe(data), entityNames: {}, catalog, texts });
const tilesOf = (data: Record<string, unknown>) =>
  Object.fromEntries(
    fixedPlacesIn(shown(data)).map((tile) => [tile.path.split(".").at(-1), tile.selector]),
  );

/** The switch to a formula (0.18) must not take a value its tile under "Fest eingestellt". */
describe("the fixed values of an own blueprint's actions", () => {
  const options = [
    { value: "a", label: "a" },
    { value: "b", label: "b" },
  ];

  it("each has its tile, and becomes an ingredient of the same kind as before the switch", () => {
    expect(tilesOf(DATA)).toEqual({
      brightness: {
        kind: "number",
        options: { mode: "box", min: 0, max: 100, unit_of_measurement: "%" },
      },
      message: { kind: "text", options: {} },
      effect: { kind: "select", options: { options } },
      colors: { kind: "select", options: { options, multiple: true } },
      flash: { kind: "boolean", options: {} },
      transition: { kind: "duration", options: {} },
      at: { kind: "time", options: {} },
      day: { kind: "date", options: {} },
      other: { kind: "number", options: { mode: "box" } },
    });
  });

  it("a formula or an ingredient there has none", () => {
    const data = { ...DATA, brightness: "{{ 5 }}", message: inputRef("limit") };
    const names = Object.keys(tilesOf(data));

    expect(names).not.toContain("brightness");
    expect(names).not.toContain("message");
    expect(names).toContain("effect");
  });

  it("the formula window knows the blueprint's variables, also behind a value fixed now", () => {
    const [block] = shown({ brightness: 40, transition: "00:00:05" }).actions;
    const editOf = (name: string) =>
      block?.chips.find((chip) => chip.edit?.path.at(-1) === name)?.edit;

    expect(editOf("brightness")?.variables).toEqual({
      names: new Map([["limit_value", "Grenze"]]),
      isEarly: false,
    });
    expect(editOf("transition")?.variables).toBeUndefined();
  });
});
