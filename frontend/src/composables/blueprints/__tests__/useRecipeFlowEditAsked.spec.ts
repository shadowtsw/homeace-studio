// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import {
  emptyRecipe,
  INGREDIENT_ROLE,
  type Ingredient,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";
import { i18n } from "@/i18n";
import { useEntriesStore } from "@/stores/entriesStore";
import { useOwnAsksStore } from "@/stores/ownAsksStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";

import { useRecipeFlowEdit } from "../useRecipeFlowEdit";

/** Automations on the own blueprint, as the list of blueprints has them. */
const users = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    load: () => Promise.resolve(),
    read: () => Promise.resolve(),
    get allRows() {
      return [{ domain: "automation", path: "homeace/flur.yaml", users: users.list }];
    },
  }),
}));
vi.mock("@/services/ownAsksService", () => ({
  fetchOwnAsks: () =>
    Promise.resolve([
      { entityId: "automation.heizung_bad", places: [{ key: "after", ids: ["flur"] }] },
    ]),
}));

/**
 * Session 109, gap 2: a trigger only the default of a place asks for is deleted. The flow shows a
 * condition that asks for a gone ID in orange; a default is shown nowhere, so nothing said that its
 * steps would never pass again.
 */
const after: Ingredient = {
  key: "after",
  name: "Danach",
  description: "",
  selector: { kind: "action", options: {} },
  field: FIELD_KIND.slot,
  role: INGREDIENT_ROLE.optional,
  section: null,
  default: [{ condition: "trigger", id: "flur" }],
};

const recipeWith = (triggers: unknown[]): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Flurlicht",
  ingredients: [after],
  flow: { triggers, conditions: [], actions: [{ sequence: { "!input": "after" } }] },
});
const hall = { trigger: "event", event_type: "flur_taste", id: "flur" };
const door = { trigger: "event", event_type: "tuer" };

function setup(recipe: Recipe) {
  const own = useOwnBlueprintStore();
  const draft = own.draftFor({ domain: "automation", path: "homeace/flur.yaml" }, recipe);
  const holder: { edit?: ReturnType<typeof useRecipeFlowEdit> } = {};
  const Host = defineComponent({
    setup() {
      holder.edit = useRecipeFlowEdit({
        draft: () => draft,
        flowId: () => "own:flur",
        recipe: () => draft.recipe,
        root: ref(null),
        flowView: ref(null),
        byKey: computed(() => new Map(draft.recipe.ingredients.map((item) => [item.key, item]))),
        marked: ref(null),
        markedFixed: ref(null),
        tileWindow: ref(null),
        windowFixed: computed(() => null),
        openWindowAt: () => undefined,
      });
      return () => null;
    },
  });
  mount(Host, { global: { plugins: [i18n] } });
  if (!holder.edit) throw new Error("no edit");
  return holder.edit;
}

const SAID = i18n.global.t("blueprints.own.removeAsked", { names: "„Danach“" }, 1);

describe("deleting a trigger only a place's default asks for (Session 109, gap 2)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    users.list = [];
  });

  it("says so under „Löschen“ and in the message after it", () => {
    const edit = setup(recipeWith([hall, door]));

    expect(edit.removeNote({ id: "triggers.0" })).toBe(SAID);
    edit.onFlowChange({ type: "remove", listPath: ["triggers"], index: 0 });
    expect(useToastStore().toasts.at(-1)?.text).toContain(SAID);
  });

  it("says nothing when another trigger keeps the ID, or for another trigger", () => {
    const edit = setup(recipeWith([hall, door, { ...door, id: "flur" }]));

    expect(edit.removeNote({ id: "triggers.0" })).toBeNull();
    expect(edit.removeNote({ id: "triggers.1" })).toBeNull();
  });
});

describe("deleting a trigger only own steps of an automation ask for (Session 140)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    users.list = ["automation.heizung_bad"];
  });

  const plain: Recipe = { ...recipeWith([hall, door]), ingredients: [{ ...after, default: [] }] };
  const NAMED = i18n.global.t(
    "flow.triggerId.ownAsks",
    { names: "„Heizung Bad“", places: "„Danach“", id: "flur" },
    1,
  );

  it("names the automation under „Löschen“ and in the message after it", async () => {
    const entries = useEntriesStore();
    entries.entries = [{ entityId: "automation.heizung_bad", name: "Heizung Bad" }] as never;
    await useOwnAsksStore().load({ domain: "automation", path: "homeace/flur.yaml" });
    const edit = setup(plain);

    expect(edit.removeNote({ id: "triggers.0" })).toBe(NAMED);
    edit.onFlowChange({ type: "remove", listPath: ["triggers"], index: 0 });
    expect(useToastStore().toasts.at(-1)?.text).toContain(NAMED);
  });

  it("says nothing for a trigger whose ID nobody asks for", async () => {
    await useOwnAsksStore().load({ domain: "automation", path: "homeace/flur.yaml" });

    expect(setup(plain).removeNote({ id: "triggers.1" })).toBeNull();
  });

  it("says nothing when another trigger keeps the ID", async () => {
    await useOwnAsksStore().load({ domain: "automation", path: "homeace/flur.yaml" });
    const triggers = [hall, { ...door, id: "flur" }];
    const kept: Recipe = { ...plain, flow: { ...plain.flow, triggers } };

    expect(setup(kept).removeNote({ id: "triggers.0" })).toBeNull();
  });
});
