import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef } from "@/core/blueprints/import/tree";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlockChip } from "@/types/editor";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { recipeDisplayFlow } from "../recipeFlow";

/**
 * Fund 91 (0.17.3): in a hand-written blueprint an ingredient is only a part of a duration
 * (`delay: {hours: 1, minutes: !input lange}`). While it is an ingredient, the flow showed only
 * "Warten [Lange Minuten]": the chip of the whole duration became the ingredient's, the fixed
 * "1 h" was gone. Made fixed, it already read "Warten 1 h [Lange Minuten]" (Fund 89); so it reads
 * now as well, with the ingredient's chip.
 */

const texts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value: string) => `${value} %`,
  offset: { none: "Kein Versatz", before: (d: string) => d, after: (d: string) => d },
  behaviors: {},
  titles: { delay: "Warten", wait_template: "Warten auf" },
  labels: { delay: "Dauer", timeout: "höchstens" },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
} as unknown as FlowTexts;

const shown = (chips: BlockChip[]): string[] =>
  chips.map(({ label, text }) => (label ? `${label}: ${text}` : text));

function recipeWith(action: unknown, keys = ["lange"]): Recipe {
  return {
    ...emptyRecipe("automation"),
    name: "Hall",
    ingredients: keys.map((key) => ({
      key,
      name: key === "lange" ? "Lange Minuten" : "Sekunden",
      description: "",
      selector: { kind: "number", options: {} },
      field: FIELD_KIND.number,
      role: INGREDIENT_ROLE.required,
      section: null,
    })),
    flow: { triggers: [], conditions: [], actions: [action] },
  };
}

function chipsOf(action: unknown, keys?: string[]): BlockChip[] {
  const flow = recipeDisplayFlow({
    recipe: recipeWith(action, keys),
    entityNames: {},
    catalog: null,
    texts,
  });
  return flow.actions[0]?.chips ?? [];
}

describe("an ingredient as a part of a duration (Fund 91)", () => {
  it("keeps the fixed part beside the ingredient: „Warten 1 h [Lange Minuten]“", () => {
    const chips = chipsOf({ delay: { hours: 1, minutes: inputRef("lange") } });

    expect(shown(chips)).toEqual(["1 h", "Lange Minuten"]);
    expect(chips[1]?.input).toBe("lange");
    expect(chips[0]?.input).toBeUndefined();
  });

  it("with only zeros beside it, the ingredient stands alone (as Fund 89 made fixed)", () => {
    const chips = chipsOf({ delay: { hours: 0, minutes: inputRef("lange") } });

    expect(shown(chips)).toEqual(["Lange Minuten"]);
  });

  it("gives each ingredient among the parts its own chip", () => {
    const delay = { hours: 1, minutes: inputRef("lange"), seconds: inputRef("sekunden") };
    const chips = chipsOf({ delay }, ["lange", "sekunden"]);

    expect(shown(chips)).toEqual(["1 h", "Lange Minuten", "Sekunden"]);
  });

  it("does the same for a duration with a name, the time limit of a wait", () => {
    const wait = {
      wait_template: "{{ true }}",
      timeout: { minutes: 5, seconds: inputRef("lange") },
    };
    const chips = chipsOf(wait);

    expect(shown(chips)).toContain("höchstens: 5 min");
    expect(chips.find((chip) => chip.input === "lange")?.text).toBe("Lange Minuten");
  });

  it("leaves a whole duration as an ingredient as it was", () => {
    expect(shown(chipsOf({ delay: inputRef("lange") }))).toEqual(["Lange Minuten"]);
  });
});
