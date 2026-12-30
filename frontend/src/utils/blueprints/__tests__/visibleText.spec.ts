import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { GATE_PROBLEM } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import en from "@/locales/en";

import { refusalText } from "../gateProblemText";
import { shownWhenText } from "../visibleText";

const i18n = createI18n({ legacy: false, locale: "de", messages: { de, en } });
const t = i18n.global.t as (
  key: string,
  values?: Record<string, unknown>,
  plural?: number,
) => string;

function ingredient(key: string, name: string, extra: Partial<Ingredient> = {}): Ingredient {
  return {
    key,
    name,
    description: "",
    selector: { kind: "boolean", options: {} },
    field: "boolean",
    role: INGREDIENT_ROLE.optional,
    default: false,
    section: null,
    ...extra,
  };
}

function recipe(): Recipe {
  return {
    formatVersion: 1,
    domain: "automation",
    name: "Cover",
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    ingredients: [
      ingredient("morning_enabled", "Morgens öffnen", { section: "morning" }),
      ingredient("morning_time", "Uhrzeit", {
        section: "morning",
        visible: { field: "morning_enabled", value: true },
      }),
      ingredient("mode", "Modus", { section: "shade" }),
      ingredient("sun", "Sonnensensor", {
        section: "shade",
        visible: [
          { field: "mode", operator: "not_eq", value: "off" },
          { field: "lux", operator: "exists" },
        ],
      }),
      ingredient("never", "Nie", { visible: false }),
    ],
    sections: [
      { key: "morning", name: "", description: "", icon: "", collapsed: false, inputs: [] },
      {
        key: "shade",
        name: "",
        description: "",
        icon: "",
        collapsed: false,
        inputs: [],
        visible: { field: "mode", operator: "in", value: ["summer", 3] },
      },
    ],
    flow: {},
  };
}

describe("shownWhenText", () => {
  it("says nothing for an input that is always shown", () => {
    expect(shownWhenText({ recipe: recipe(), key: "morning_enabled", t })).toBeNull();
  });

  it("names the inputs by their names and a switch as an / aus", () => {
    expect(shownWhenText({ recipe: recipe(), key: "morning_time", t })).toBe(
      "Nur sichtbar, wenn „Morgens öffnen“ an ist.",
    );
  });

  it("puts the section's conditions first and joins all with und; an unknown field by its key", () => {
    expect(shownWhenText({ recipe: recipe(), key: "sun", t })).toBe(
      "Nur sichtbar, wenn „Modus“ eins von „summer“, 3 ist und „Modus“ nicht „off“ ist und „lux“ ausgefüllt ist.",
    );
  });

  it("says when HA never shows it", () => {
    expect(shownWhenText({ recipe: recipe(), key: "never", t })).toBe(
      "Nie sichtbar: Home Assistant nimmt immer die Vorgabe.",
    );
  });
});

describe("refusalText", () => {
  const unknown = (path: string, key: string) => ({
    code: GATE_PROBLEM.unknownKey,
    path,
    params: { key },
  });

  it("names an unknown key and the first input it sits at, never asks whether the YAML is broken", () => {
    const problems = [
      unknown("blueprint.input.morning_section.input.morning_time.visible", "visible"),
      unknown("blueprint.input.morning_section.input.morning_use_sun.visible", "visible"),
      unknown("blueprint.input.shade.input.sun.visible", "visible"),
    ];
    const text = refusalText({ problems, t });
    expect(text).toBe(
      "Diese Blueprint nutzt etwas, das HomeAce noch nicht kennt: „visible“ bei „morning_time“. Dazu kommen 2 weitere Stellen.",
    );
    expect(text).not.toContain("kaputt");
  });

  it("names a key outside the inputs without a place, and cuts long names", () => {
    expect(refusalText({ problems: [unknown("blueprint.homepage", "homepage")], t })).toBe(
      "Diese Blueprint nutzt etwas, das HomeAce noch nicht kennt: „homepage“.",
    );
    const long = "x".repeat(300);
    expect(refusalText({ problems: [unknown(`blueprint.input.${long}.foo`, "foo")], t })).toContain(
      `„${"x".repeat(60)}“.`,
    );
  });

  it("names a visible HA would not read, with its input", () => {
    const problems = [
      {
        code: GATE_PROBLEM.badVisible,
        path: "blueprint.input.sec.input.morning_time.visible.operator",
        params: { reason: "badOperator" },
      },
    ];
    expect(refusalText({ problems, t })).toBe(
      "Die Bedingung „Nur sichtbar, wenn …“ bei „morning_time“ ist nicht so geschrieben, wie Home Assistant sie liest.",
    );
  });

  it("keeps the plain groups for the other problems", () => {
    expect(refusalText({ problems: [{ code: GATE_PROBLEM.tooLarge, path: "" }], t })).toBe(
      "Der Text ist zu groß für eine Blueprint.",
    );
    expect(
      refusalText({
        problems: [{ code: GATE_PROBLEM.duplicateKey, path: "", params: { line: 4 } }],
        t,
      }),
    ).toContain("(Zeile 4)");
  });

  it("names a key that is no text with its line and the way out (0.18, Fund 177)", () => {
    const problems = [{ code: GATE_PROBLEM.keyNotText, path: "", params: { line: 9 } }];
    expect(refusalText({ problems, t })).toMatch(/Hol sie über Home Assistant\. \(Zeile 9\)$/);
  });
});
