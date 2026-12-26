// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { emptyRecipe, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";

/** What reading the file gives now; `read` counts the forced reads. */
const file = vi.hoisted(() => ({ read: null as unknown, forced: 0 }));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    load: () => Promise.resolve(),
    read: (_target: unknown, { force = false } = {}) => {
      if (force) file.forced += 1;
      return Promise.resolve();
    },
    readOf: () => file.read,
  }),
}));

const HALL = { domain: "automation", path: "homeace/hall.yaml" } as const;
const recipe = (name: string, description = ""): Recipe => ({
  ...emptyRecipe("automation"),
  name,
  description,
  flow: { triggers: [], conditions: [], actions: [{ delay: 1 }] },
});
const inHa = (saved: Recipe, fileHash: string) => ({
  status: "ok",
  view: { checked: { isOk: true, recipe: saved, problems: [] }, fileHash },
});

const own = () => useOwnBlueprintStore();

beforeEach(() => {
  setActivePinia(createPinia());
  file.read = null;
  file.forced = 0;
});

/** Fund 66 (Session 124): "Verwerfen" brought back the state the page was opened with. */
describe("ownBlueprint: „Verwerfen“ shows what Home Assistant holds now (0.17.3, Fund 66)", () => {
  it("someone saved meanwhile: the draft goes to their version, with its hash", async () => {
    const draft = own().draftFor(HALL, recipe("Hall"), "hash 1");
    own().editIdentity(draft, "description", "mine");
    // Another tab saved version 2 with another name meanwhile
    file.read = inHa(recipe("Hall upstairs", "theirs"), "hash 2");

    await own().discardToHa(draft);

    expect(file.forced).toBe(1);
    expect(draft.recipe.name).toBe("Hall upstairs");
    expect(draft.recipe.description).toBe("theirs");
    expect(draft.base.name).toBe("Hall upstairs");
    expect(draft.baseHash).toBe("hash 2");
    expect(own().isDirty(draft)).toBe(false);
  });

  it("edited on while HA is read: those edits stay, on the state they started from", async () => {
    const draft = own().draftFor(HALL, recipe("Hall"), "hash 1");
    own().editIdentity(draft, "description", "mine");
    file.read = inHa(recipe("Hall upstairs"), "hash 2");

    const discarding = own().discardToHa(draft);
    own().editIdentity(draft, "description", "typed after");
    await discarding;

    expect(draft.recipe.description).toBe("typed after");
    expect(draft.base.name).toBe("Hall");
    expect(draft.baseHash).toBe("hash 1");
  });

  it("HA cannot be read: the saved version shows, as before", async () => {
    const draft = own().draftFor(HALL, recipe("Hall"), "hash 1");
    own().editIdentity(draft, "description", "mine");
    file.read = { status: "error", error: new Error("offline") };

    await own().discardToHa(draft);

    expect(draft.recipe.description).toBe("");
    expect(draft.baseHash).toBe("hash 1");
    expect(own().isDirty(draft)).toBe(false);
  });
});
