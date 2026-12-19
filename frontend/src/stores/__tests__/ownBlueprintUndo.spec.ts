// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef } from "@/core/blueprints/import/tree";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import {
  emptyRecipe,
  INGREDIENT_ROLE,
  type Ingredient,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import type { ConfigPath, FlowChange } from "@/types/editor";
import { ownPutBack, ownState } from "@/utils/blueprints/ownPutBack";
import { plainCopy } from "@/utils/plainCopy";

vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

const number = (key: string): Ingredient => ({
  key,
  name: key.toUpperCase(),
  description: "",
  selector: { kind: "number", options: {} },
  field: FIELD_KIND.number,
  role: INGREDIENT_ROLE.required,
  section: null,
});
const place: Ingredient = {
  ...number("steps"),
  selector: { kind: "action", options: {} },
  field: FIELD_KIND.slot,
  role: INGREDIENT_ROLE.optional,
  default: [],
};
const wait = (key: string) => ({ delay: { seconds: inputRef(key) } });

/** Four waits, each with its own ingredient, the second in a "Wenn / Dann" beside a place. */
const saved = (): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall",
  ingredients: [number("a"), number("b"), number("c"), place, number("d")],
  flow: {
    triggers: [{ trigger: "event", event_type: "button", id: "press" }],
    conditions: [],
    actions: [
      wait("a"),
      {
        if: [{ condition: "trigger", id: "press" }],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [wait("b"), { sequence: inputRef("steps") }],
      },
      wait("c"),
      wait("d"),
    ],
  },
});

const remove = (listPath: ConfigPath, index: number): FlowChange => ({
  type: "remove",
  listPath,
  index,
});

function setup() {
  const own = useOwnBlueprintStore();
  const flowUndo = useFlowUndoStore();
  const toasts = useToastStore();
  const draft = own.draftFor({ domain: "automation", path: "homeace/hall.yaml" }, saved());
  return {
    own,
    draft,
    /**
     * A change as the page sends it (`useRecipeFlowEdit`); a removal gives its "Rückgängig", which
     * answers whether it went.
     */
    change(change: FlowChange): () => boolean {
      const before = ownState(draft);
      own.changeFlow(draft, change);
      const putBack = ownPutBack({ draft, change, before, after: ownState(draft) });
      flowUndo.changed({ flowId: "hall", change, putBack });
      const offer = toasts.toasts.at(-1);
      return () => {
        offer?.undo?.();
        return toasts.toasts.at(-1)?.tone !== "error";
      };
    },
  };
}

const keysOf = (draft: OwnDraft): string[] => draft.recipe.ingredients.map(({ key }) => key);

describe("„Rückgängig“ after „Löschen“ in an own blueprint (0.17.1)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("brings back the step, the ingredients that went along and their places in the card", () => {
    const { own, draft, change } = setup();
    const undo = change(remove(["actions"], 1));
    expect(keysOf(draft)).toEqual(["a", "c", "d"]);

    expect(undo()).toBe(true);

    expect(plainCopy(draft.recipe)).toEqual(saved());
    expect(own.isDirty(draft)).toBe(false);
  });

  it("keeps later work: another step gone, a new name, a step moved up", () => {
    const { own, draft, change } = setup();
    const undo = change(remove(["actions"], 1));
    change(remove(["actions"], 1));
    own.editWords(draft, { key: "a", name: "Anfang" });
    change({ type: "move", listPath: ["actions"], from: 1, to: 0 });

    expect(undo()).toBe(true);

    expect(keysOf(draft)).toEqual(["a", "b", "steps", "d"]);
    expect(draft.recipe.ingredients[0]?.name).toBe("Anfang");
    const actions = plainCopy(draft.recipe.flow.actions) as unknown[];
    expect(actions).toHaveLength(3);
    for (const index of [0, 1, 3]) {
      expect(actions).toContainEqual((saved().flow.actions as unknown[])[index]);
    }
  });

  it("two deleted, the older one back first: both stand as before", () => {
    const { own, draft, change } = setup();
    const first = change(remove(["actions"], 0));
    const second = change(remove(["actions"], 1));

    expect([first(), second()]).toEqual([true, true]);
    expect(plainCopy(draft.recipe)).toEqual(saved());
    expect(own.isDirty(draft)).toBe(false);
  });

  it("a fixed value still missing in it is missing again, at its place now", () => {
    const { own, draft, change } = setup();
    own.setMode(draft, { key: "b" }, PLACE_MODE.fixed);
    expect(draft.missing).toEqual(["actions.1.then.0.delay.seconds"]);
    const undo = change(remove(["actions"], 1));
    expect(draft.missing).toEqual([]);
    change(remove(["actions"], 0));

    expect(undo()).toBe(true);

    expect(draft.missing).toEqual(["actions.0.then.0.delay.seconds"]);
  });

  it("changes nothing when its ingredient was made fixed since", () => {
    const { own, draft, change } = setup();
    // The same ingredient in two steps: it stays when one goes
    change({ type: "duplicate", listPath: ["actions"], index: 0 });
    const undo = change(remove(["actions"], 0));
    expect(keysOf(draft)).toContain("a");
    own.setMode(draft, { key: "a" }, PLACE_MODE.fixed);
    const left = plainCopy(ownState(draft));

    expect(undo()).toBe(false);
    expect(plainCopy(ownState(draft))).toEqual(left);
  });

  it("does not double the step once the draft was thrown away", () => {
    const { own, draft, change } = setup();
    const undo = change(remove(["actions"], 0));
    own.discard(draft);

    expect(undo()).toBe(false);
    expect(plainCopy(draft.recipe)).toEqual(saved());
  });
});
