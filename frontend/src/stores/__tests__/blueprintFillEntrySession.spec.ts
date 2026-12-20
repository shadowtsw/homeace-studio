import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { reactive } from "vue";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "../blueprintFillStore";

const recipe: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Hall light",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  ingredients: [
    {
      key: "lamp",
      name: "Lamp",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing",
      role: "required",
      section: null,
    },
  ],
  sections: [],
  flow: { triggers: [], conditions: [], actions: [] },
};

describe("the values of a finished entry in the list column", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows no list while the recipe of another version is still being read (0.17.2)", () => {
    const store = useBlueprintFillStore();
    const entry = reactive({
      recipe: recipe as Recipe | null,
      values: {},
      marked: "lamp",
      setValue: () => undefined,
      mark: () => undefined,
      isEntry: true,
      entityId: "automation.hall",
    });
    store.setEntrySession(entry as unknown as Parameters<typeof store.setEntrySession>[0]);
    expect(store.isListShown).toBe(true);

    // "Wert eintragen …" asks for version 2: the view takes its session back only a moment later
    entry.recipe = null;
    expect(store.isListShown).toBe(false);

    entry.recipe = recipe;
    expect(store.isListShown).toBe(true);
  });
});
