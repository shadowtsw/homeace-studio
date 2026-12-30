import { describe, expect, it } from "vitest";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";

import { slotNameFor, type SlotNameWords } from "../slotNames";

const words: SlotNameWords = {
  button: ({ number, press }) =>
    `Taste ${number} ${{ short_release: "kurz", long_press: "lang", double_press: "doppelt" }[press]}`,
  fallback: (number) => `Eigene Schritte ${number}`,
  numbered: ({ name, number }) => `${name} ${number}`,
};

const named = (name: string): Ingredient => ({
  key: name,
  name,
  description: "",
  selector: { kind: "action", options: {} },
  field: "slot",
  role: "optional",
  default: [],
  section: null,
});

function recipeWith(flow: Recipe["flow"], names: string[] = []): Recipe {
  return {
    formatVersion: 1,
    domain: "automation",
    name: "Lichtschalter",
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    ingredients: names.map(named),
    sections: [],
    flow,
  };
}

const pressed = (press: string) => [
  { condition: "state", entity_id: "event.somrig", attribute: "event_type", state: press },
];

describe("slotNameFor (0.17-Fund 15)", () => {
  const flow = {
    actions: [
      // oxlint-disable-next-line unicorn/no-thenable
      { if: pressed("1_short_release"), then: [], else: [] },
      // oxlint-disable-next-line unicorn/no-thenable
      { if: [{ condition: "template", value_template: "{{ x == '2_long_press' }}" }], then: [] },
      {
        choose: [{ conditions: pressed("3_double_press"), sequence: [] }],
        default: [],
      },
    ],
  };

  it("names a branch by the press its condition checks", () => {
    expect(slotNameFor({ recipe: recipeWith(flow), listPath: ["actions", 0, "then"], words })).toBe(
      "Taste 1 kurz",
    );
    expect(slotNameFor({ recipe: recipeWith(flow), listPath: ["actions", 1, "then"], words })).toBe(
      "Taste 2 lang",
    );
    expect(
      slotNameFor({
        recipe: recipeWith(flow),
        listPath: ["actions", 2, "choose", 0, "sequence"],
        words,
      }),
    ).toBe("Taste 3 doppelt");
  });

  it("names the steps after a wait by the press it waits for, not those after the time ran out", () => {
    const wait = { wait_for_trigger: pressed("1_short_release"), on_complete: [], on_timeout: [] };
    const recipe = recipeWith({ actions: [wait] });
    const nameIn = (key: string) => slotNameFor({ recipe, listPath: ["actions", 0, key], words });

    expect(nameIn("on_complete")).toBe("Taste 1 kurz");
    expect(nameIn("on_timeout")).toBe("Eigene Schritte 1");
  });

  it("numbers a name that is taken", () => {
    const recipe = recipeWith(flow, ["Taste 1 kurz", "Taste 1 kurz 2"]);
    expect(slotNameFor({ recipe, listPath: ["actions", 0, "then"], words })).toBe("Taste 1 kurz 3");
  });

  it("falls back to the first free 'Eigene Schritte N' (Sonst, top level, no press)", () => {
    expect(slotNameFor({ recipe: recipeWith(flow), listPath: ["actions", 0, "else"], words })).toBe(
      "Eigene Schritte 1",
    );
    expect(
      slotNameFor({
        recipe: recipeWith(flow, ["Eigene Schritte 1"]),
        listPath: ["actions"],
        words,
      }),
    ).toBe("Eigene Schritte 2");
    expect(
      slotNameFor({ recipe: recipeWith(flow), listPath: ["actions", 2, "default"], words }),
    ).toBe("Eigene Schritte 1");
  });
});
