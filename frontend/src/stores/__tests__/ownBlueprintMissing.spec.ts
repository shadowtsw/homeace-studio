import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef, valueAt } from "@/core/blueprints/import/tree";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";

vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/** An own blueprint: wait, then the hall lamp at a brightness the user must give (no default). */
const saved = (): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall",
  ingredients: [
    {
      key: "helligkeit",
      name: "Helligkeit",
      description: "",
      selector: { kind: "number", options: {} },
      field: FIELD_KIND.number,
      role: INGREDIENT_ROLE.required,
      section: null,
    },
  ],
  flow: {
    triggers: [{ trigger: "event", event_type: "button" }],
    conditions: [],
    actions: [
      { delay: "00:00:05" },
      {
        action: "light.turn_on",
        target: { entity_id: "light.flur" },
        data: { brightness_pct: inputRef("helligkeit") },
      },
    ],
  },
});

const target = { domain: "automation", path: "homeace/hall.yaml" } as const;

function fixedWithoutValue() {
  const own = useOwnBlueprintStore();
  const draft = own.draftFor(target, saved());
  own.setMode(draft, { key: "helligkeit" }, PLACE_MODE.fixed);
  expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);
  return { own, draft };
}

const brightnessAt = (index: number): FixedPlace => ({
  path: `actions.${index}.data.brightness_pct`,
  blockId: `actions.${index}`,
  title: "Brightness",
  text: "",
  icon: "mdi-brightness-6",
  edit: { path: ["actions", index, "data", "brightness_pct"], title: "Brightness" } as never,
  selector: { kind: "number", options: {} },
});

describe("a fixed value still missing stays missing (review 16.12., finding 2)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("another step moved: the missing value moves with its step and saving stays locked", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 0, to: 1 });

    expect(draft.missing).toEqual(["actions.0.data.brightness_pct"]);
    expect(valueAt(draft.recipe.flow, "actions.0.data.brightness_pct")).toBeNull();
  });

  it("another step deleted or added: still missing, at its new place", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });
    expect(draft.missing).toEqual(["actions.0.data.brightness_pct"]);

    own.changeFlow(draft, { type: "insert", listPath: ["actions"], item: { delay: "00:00:01" } });
    expect(draft.missing).toEqual(["actions.0.data.brightness_pct"]);
  });

  it("its own step deleted: nothing is missing any more", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 1 });

    expect(draft.missing).toEqual([]);
  });

  it("its step duplicated: both copies miss the value", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "duplicate", listPath: ["actions"], index: 1 });

    expect([...draft.missing].sort()).toEqual([
      "actions.1.data.brightness_pct",
      "actions.2.data.brightness_pct",
    ]);
  });

  it("a value typed in ends it; an empty one does not", () => {
    const { own, draft } = fixedWithoutValue();
    const path = ["actions", 1, "data", "brightness_pct"];

    own.changeFlow(draft, { type: "set", path, value: "" });
    expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);

    own.changeFlow(draft, { type: "set", path, value: 40 });
    expect(draft.missing).toEqual([]);
  });

  it("a place for own steps made before it: still missing, the values stay as they were", () => {
    const { own, draft } = fixedWithoutValue();

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "Vorher",
      keepSteps: true,
    });

    expect(made?.key).toBe("vorher");
    expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);
    expect(draft.recipe.ingredients.at(-1)?.default).toEqual([{ delay: "00:00:05" }]);
    expect(JSON.stringify(draft.recipe)).not.toContain("homeace-follow");
  });

  it("the fixed ingredient comes back at its moved place with its key and name", () => {
    const { own, draft } = fixedWithoutValue();
    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });

    const key = own.setMode(draft, { fixed: brightnessAt(0) }, PLACE_MODE.required);

    expect(key).toBe("helligkeit");
    expect(draft.recipe.ingredients.find((item) => item.key === key)?.name).toBe("Helligkeit");
    expect(draft.missing).toEqual([]);
  });
});
