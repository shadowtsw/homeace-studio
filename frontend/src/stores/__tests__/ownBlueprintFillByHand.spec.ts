import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef, valueAt } from "@/core/blueprints/import/tree";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import type { DisplayBlock, DisplayFlow, EditorCatalog } from "@/types/editor";
import { withMissingFields } from "@/utils/blueprints/missingFields";
import { fixedPlacesIn } from "@/utils/blueprints/ownPlaces";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/**
 * The rest of Session 114 (0.17.3): blueprints written by hand put an ingredient where HomeAce never
 * makes one. Made fixed without a value, each such place locked saving with no field to fill it, and
 * "beliebiger Zustand" or "ist nicht" left the lock on. Every locked place has a way to be filled.
 */

const texts = {
  titles: {},
  labels: {},
  choices: {},
  variants: {},
  behaviors: {},
  entity: "Entität",
} as unknown as FlowTexts;

const catalog: EditorCatalog = {
  triggers: {},
  conditions: {},
  actions: {
    "light.turn_on": {
      name: "Einschalten",
      description: null,
      target: { entity: [{ domain: ["light"] }] },
      fields: {
        rgb_color: {
          name: "Farbe",
          description: null,
          required: false,
          selector: { color_rgb: {} },
        },
      },
    },
  },
};

const value = inputRef("wert");
const light = { entity_id: "light.flur" };
const isOn = { condition: "state", entity_id: "light.flur", state: "on" };
const turnOn = (data: object) => ({ action: "light.turn_on", target: light, data });

/** Where the hand-written blueprint puts the ingredient, and what the user gives there. */
const PLACES: [string, object, unknown][] = [
  ["a part of a duration", { delay: { hours: 1, minutes: value } }, 5],
  ["a single step instead of a list", { repeat: { count: 2, sequence: { delay: value } } }, "0:05"],
  // oxlint-disable-next-line unicorn/no-thenable
  ["a single step after „dann“", { if: [isOn], then: { delay: value } }, "0:05"],
  ["a value inside a list of data", turnOn({ rgb_color: [value, 0, 0] }), 255],
  ["a value inside nested data", turnOn({ extra: { level: value } }), "hoch"],
];

const saved = (list: "triggers" | "actions", item: object): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall",
  ingredients: [
    {
      key: "wert",
      name: "Wert",
      description: "",
      selector: { kind: "text", options: {} },
      field: FIELD_KIND.text,
      role: INGREDIENT_ROLE.required,
      section: null,
    },
  ],
  flow: { triggers: [], conditions: [], actions: [], [list]: [item] },
});

const target = { domain: "automation", path: "homeace/hall.yaml" } as const;

function fixedWithoutValue(list: "triggers" | "actions", item: object) {
  const own = useOwnBlueprintStore();
  const draft = own.draftFor(target, saved(list, item));
  own.setMode(draft, { key: "wert" }, PLACE_MODE.fixed);
  expect(draft.missing).toHaveLength(1);
  return { own, draft, missing: draft.missing[0] ?? "" };
}

/** The flow as the recipe page shows it to the draft. */
const shownTo = (draft: OwnDraft): DisplayFlow => {
  const { recipe, missing: missingPaths } = draft;
  const flow = recipeDisplayFlow({ recipe, entityNames: {}, catalog, texts, missingPaths });
  return withMissingFields(flow, draft);
};

const blocksOf = (flow: DisplayFlow): DisplayBlock[] => {
  const all: DisplayBlock[] = [];
  const visit = (block: DisplayBlock): void => {
    all.push(block);
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
  return all;
};

describe("a hand-written place made fixed without a value (0.17.3, Session 114)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it.each(PLACES)("%s: has a field, and the value given there frees saving", (_, item, given) => {
    const { own, draft, missing } = fixedWithoutValue("actions", item);

    const flow = shownTo(draft);
    const chips = blocksOf(flow).flatMap((block) => block.chips);
    const asking = chips.filter((chip) => chip.edit?.path.join(".") === missing);
    expect(asking.map((chip) => [chip.text, chip.isMissing])).toEqual([["Wert", true]]);
    // Its tile under "Fest eingestellt", the way back to "Pflicht"
    expect(fixedPlacesIn(flow).map((place) => place.path)).toContain(missing);

    own.changeFlow(draft, { type: "set", path: asking[0]?.edit?.path ?? [], value: given });
    expect(draft.missing).toEqual([]);
    expect(valueAt(draft.recipe.flow, missing)).toEqual(given);
  });

  it("a part of a duration: the whole duration given again frees saving as well", () => {
    const { own, draft } = fixedWithoutValue("actions", PLACES[0]?.[1] ?? {});

    own.changeFlow(draft, { type: "set", path: ["actions", 0, "delay"], value: "01:05:00" });

    expect(draft.missing).toEqual([]);
  });

  it("the whole given again with the part still empty keeps it missing", () => {
    const { own, draft, missing } = fixedWithoutValue("actions", PLACES[0]?.[1] ?? {});

    const still = { hours: 2, minutes: null };
    own.changeFlow(draft, { type: "set", path: ["actions", 0, "delay"], value: still });

    expect(draft.missing).toEqual([missing]);
  });
});

describe("a state made fixed without a value (0.17.3, Session 114)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const state = { trigger: "state", entity_id: "light.flur", to: value };

  it("„beliebiger Zustand“ frees saving: `null` is HA's any state there", () => {
    const { own, draft } = fixedWithoutValue("triggers", state);
    // Its field is the one of the flow view; no second one beside it
    const chips = blocksOf(shownTo(draft)).flatMap((block) => block.chips);
    expect(chips.filter((chip) => chip.edit?.path.at(-1) === "to")).toHaveLength(1);

    own.changeFlow(draft, { type: "set", path: ["triggers", 0, "to"], value: null });

    expect(draft.missing).toEqual([]);
    expect(draft.recipe.flow.triggers).toEqual([{ ...state, to: null }]);
  });

  it("„ist nicht“ frees saving: the value now stands at `not_to`, `to` is gone", () => {
    const { own, draft } = fixedWithoutValue("triggers", state);

    // What the popover sends for "ist nicht": the value at the other field, the old one taken out
    own.changeFlow(draft, { type: "set", path: ["triggers", 0, "not_to"], value: "on" });
    own.changeFlow(draft, { type: "set", path: ["triggers", 0, "to"], value: undefined });

    expect(draft.missing).toEqual([]);
    const { to: _gone, ...rest } = state;
    expect(draft.recipe.flow.triggers).toEqual([{ ...rest, not_to: "on" }]);
  });

  it("an empty value elsewhere still keeps the lock", () => {
    const { own, draft, missing } = fixedWithoutValue("actions", turnOn({ brightness_pct: value }));

    own.changeFlow(draft, {
      type: "set",
      path: ["actions", 0, "data", "brightness_pct"],
      value: null,
    });

    expect(draft.missing).toEqual([missing]);
  });
});
