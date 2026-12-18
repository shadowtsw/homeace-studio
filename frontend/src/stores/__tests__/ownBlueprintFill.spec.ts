import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef, valueAt } from "@/core/blueprints/import/tree";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { DisplayBlock, EditorCatalog } from "@/types/editor";
import { fixedPlacesIn } from "@/utils/blueprints/ownPlaces";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/**
 * A required ingredient made fixed leaves its place without a value, and saving waits for it. So
 * every such place needs a field in the flow, or only "Verwerfen" helps (review of Session 110,
 * finding 2, and what its click case found beside it). Devices and entities never become fixed.
 */

const texts = {
  titles: {},
  labels: {},
  choices: {},
  variants: {},
  behaviors: {},
  entity: "Entität",
} as unknown as FlowTexts;

const field = (selector: Record<string, unknown>) => ({
  name: "Wert",
  description: null,
  required: true,
  selector,
});

const catalog: EditorCatalog = {
  triggers: {},
  conditions: {},
  actions: {
    "light.turn_on": {
      name: "Einschalten",
      description: null,
      target: { entity: [{ domain: ["light"] }] },
      fields: {
        brightness_pct: field({ number: { min: 1, max: 100 } }),
        for: field({ duration: {} }),
        at: field({ time: {} }),
        text: field({ text: {} }),
      },
    },
  },
};

const value = inputRef("wert");
const light = { entity_id: "light.flur" };
const state = { trigger: "state", entity_id: "light.flur" };
const limit = { trigger: "numeric_state", entity_id: "sensor.lux" };

/** Where the ingredient stands, and what the user gives there. */
const PLACES: [string, "triggers" | "conditions" | "actions", object, unknown][] = [
  ["a wait", "actions", { delay: value }, { minutes: 5 }],
  ["how long a wait lasts", "actions", { wait_template: "{{ x }}", timeout: value }, "00:05:00"],
  ["how often", "actions", { repeat: { count: value, sequence: [] } }, 3],
  ["how long a state lasts", "triggers", { ...state, for: value }, "00:05:00"],
  ["a limit", "triggers", { ...limit, above: value }, 20],
  ["a time", "triggers", { trigger: "time", at: value }, "07:00:00"],
  ["an offset", "triggers", { trigger: "sun", event: "sunset", offset: value }, "00:30:00"],
  ["a time as a condition", "conditions", { condition: "time", after: value }, "07:00:00"],
  [
    "a limit as a condition",
    "conditions",
    { ...limit, condition: "numeric_state", below: value },
    5,
  ],
  [
    "a number",
    "actions",
    { action: "light.turn_on", target: light, data: { brightness_pct: value } },
    5,
  ],
  [
    "a duration",
    "actions",
    { action: "light.turn_on", target: light, data: { for: value } },
    "00:01:00",
  ],
  [
    "a time of an action",
    "actions",
    { action: "light.turn_on", target: light, data: { at: value } },
    "07:00:00",
  ],
  ["a text", "actions", { action: "light.turn_on", target: light, data: { text: value } }, "Hallo"],
  [
    "a value beside a formula",
    "actions",
    { action: "light.turn_on", target: "{{ ziele }}", data: { text: value } },
    "Hallo",
  ],
];

const saved = (list: string, item: object): Recipe => ({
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

const blocksOf = (recipe: Recipe, missingPaths: string[] = []): DisplayBlock[] => {
  const flow = recipeDisplayFlow({ recipe, entityNames: {}, catalog, texts, missingPaths });
  return [...flow.triggers, ...flow.conditions, ...flow.actions];
};

describe("a required ingredient made fixed without a value (0.17.0)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it.each(PLACES)(
    "%s: has a field, and the value given there frees saving",
    (_name, list, item, given) => {
      const own = useOwnBlueprintStore();
      const target = { domain: "automation", path: "homeace/hall.yaml" } as const;
      const draft = own.draftFor(target, saved(list, item));
      own.setMode(draft, { key: "wert" }, PLACE_MODE.fixed);
      const [missing = ""] = draft.missing;
      expect(draft.missing).toHaveLength(1);

      const chips = blocksOf(draft.recipe, draft.missing).flatMap((block) => block.chips);
      const edits = chips.flatMap((chip) =>
        chip.edit?.path.join(".") === missing ? [chip.edit] : [],
      );
      expect(edits).toHaveLength(1);
      // Its tile under "Fest eingestellt", the way back to "Pflicht"
      const { recipe, missing: missingPaths } = draft;
      const flow = recipeDisplayFlow({ recipe, entityNames: {}, catalog, texts, missingPaths });
      expect(fixedPlacesIn(flow).map((place) => place.path)).toContain(missing);

      own.changeFlow(draft, { type: "set", path: edits[0]?.path ?? [], value: given });
      expect(draft.missing).toEqual([]);
      expect(valueAt(draft.recipe.flow, missing)).toEqual(given);
    },
  );

  // `null` is a value there ("any state"); a state never becomes a setting, so it has no tile
  it("a state: asked for once, not shown as any state as well", () => {
    const own = useOwnBlueprintStore();
    const target = { domain: "automation", path: "homeace/hall.yaml" } as const;
    const draft = own.draftFor(target, saved("triggers", { ...state, to: value }));
    own.setMode(draft, { key: "wert" }, PLACE_MODE.fixed);

    const chips = blocksOf(draft.recipe, draft.missing).flatMap((block) => block.chips);
    const to = chips.filter((chip) => chip.edit?.path.at(-1) === "to");
    expect(to.map((chip) => chip.isMissing)).toEqual([true]);
  });

  // HA's own `null` in a flow nothing waits for stays as it was (73 findings of probe 16)
  it.each(PLACES)("%s: `null` in a flow that waits for nothing has no new field", (...place) => {
    const [, list, item] = place;
    const empty = JSON.parse(JSON.stringify(item), (_key, part) =>
      JSON.stringify(part) === JSON.stringify(value) ? null : part,
    ) as object;
    const chips = blocksOf(saved(list, empty)).flatMap((block) => block.chips);

    expect(chips.filter((chip) => chip.isMissing && chip.edit?.value === null)).toEqual([]);
  });
});
