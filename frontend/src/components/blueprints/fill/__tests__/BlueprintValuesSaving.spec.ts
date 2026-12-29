// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Raw } from "@/core/blueprints/import/tree";
import { emptyRecipe, INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import {
  fetchBlueprintValues,
  saveBlueprintValues,
  type BlueprintFlowValues,
  type SavedValues,
} from "@/services/blueprintsService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import RecipeView from "../../recipe/RecipeView.vue";
import BlueprintValuesView from "../BlueprintValuesView.vue";

const recipe = vi.hoisted(() => ({ value: null as unknown }));
/** "Wert eintragen …" onto version 2; its row in the dialog said nothing more. */
const FILLING = { target: { domain: "automation", path: "demo/hall.yaml" }, number: 2, hints: [] };
const moveToVersion = vi.hoisted(() => ({
  filling: null as unknown,
  finish: vi.fn<() => Promise<boolean>>(),
}));

vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<object>()),
  fetchBlueprintValues: vi.fn<(entityId: string) => Promise<BlueprintFlowValues>>(),
  saveBlueprintValues: vi.fn<(options: { values: Raw }) => Promise<SavedValues>>(),
  fetchRunning: vi.fn<() => Promise<string[]>>(() => Promise.resolve([])),
  fetchDevices: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    read: () => Promise.resolve(),
    readOf: () => ({
      status: "ok",
      view: { checked: { isOk: true, recipe: recipe.value, problems: [] } },
    }),
  }),
}));
vi.mock("@/stores/blueprintVersionsStore", () => ({
  useBlueprintVersionsStore: () => ({
    isBusy: false,
    fillingFor: () => moveToVersion.filling,
    finishFilling: moveToVersion.finish,
    stopFilling: () => undefined,
  }),
}));

const ID = "automation.flur";
const ingredient = (key: string): Ingredient => ({
  key,
  name: key,
  description: "",
  selector: { kind: "number", options: {} },
  field: FIELD_KIND.number,
  role: INGREDIENT_ROLE.optional,
  section: null,
});
const SAVED: SavedValues = { warnings: [], path: "demo/hall.yaml", version: null };
const storedWith = (values: Raw): BlueprintFlowValues =>
  ({ domain: "automation", path: "demo/hall.yaml", values }) as unknown as BlueprintFlowValues;

function setUp() {
  return mount(BlueprintValuesView, {
    props: { entry: { entityId: ID, name: "Flur" } as Entry, isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true, RecipeView: true, ConditionalDialog: true },
    },
  });
}

/** The entry with "wait: 1" in HA, "wait: 2" being saved. */
async function startSaving() {
  let endSave!: () => void;
  vi.mocked(saveBlueprintValues).mockReturnValueOnce(
    new Promise((resolve) => (endSave = () => resolve(SAVED))),
  );
  const wrapper = setUp();
  await flushPromises();
  const set = async (key: string, value: unknown) => {
    wrapper.findComponent(RecipeView).vm.$emit("set-value", key, value);
    await flushPromises();
  };
  await set("wait", 2);
  return {
    wrapper,
    set,
    shown: () => wrapper.findComponent(RecipeView).props("values"),
    async save() {
      wrapper.findComponent(SaveFooter).vm.$emit("save");
      await flushPromises();
    },
    async finish() {
      endSave();
      await flushPromises();
    },
  };
}

/** A step deleted in a place for own steps, as `useLaneFlow` tells it. */
function deleteStepIn(place: string): void {
  useFlowUndoStore().changed({
    flowId: `${ID}#${place}`,
    change: { type: "remove", listPath: ["actions"], index: 0 },
    putBack: () => null,
  });
}
const offers = () => useToastStore().toasts.filter((toast) => toast.undo).length;

beforeEach(() => {
  setActivePinia(createPinia());
  useStudioStore().selectEntry(ID);
  recipe.value = {
    ...emptyRecipe("automation"),
    name: "Hall",
    ingredients: [ingredient("wait"), ingredient("other")],
  };
  moveToVersion.filling = null;
  vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 1 }));
  vi.mocked(saveBlueprintValues).mockReset();
});

/** Review finding 2 (Session 119): a tile changed while its values are saved was thrown away. */
describe("BlueprintValuesView: edited on while saving (0.17.1)", () => {
  it("a target that names nothing is sent as no value, as the tile says (finding 6)", async () => {
    const lights = { ...ingredient("lights"), field: FIELD_KIND.thing };
    recipe.value = {
      ...emptyRecipe("automation"),
      ingredients: [ingredient("wait"), { ...lights, selector: { kind: "target", options: {} } }],
    };
    vi.mocked(fetchBlueprintValues).mockResolvedValue(
      storedWith({ wait: 1, lights: { entity_id: [] } }),
    );
    const page = await startSaving();

    await page.save();
    await page.finish();

    expect(saveBlueprintValues).toHaveBeenCalledWith({
      entityId: ID,
      values: { wait: 2 },
      base: { wait: 1, lights: { entity_id: [] } },
    });
    expect(page.shown()).toEqual({ wait: 2 });
  });

  it("a tile changed since sending stays unsaved and goes with the next save", async () => {
    const { wrapper, set, shown, save, finish } = await startSaving();
    await save();
    await set("other", 9);
    await finish();

    expect(vi.mocked(saveBlueprintValues).mock.calls[0]?.[0]).toEqual({
      entityId: ID,
      values: { wait: 2 },
      base: { wait: 1 },
    });
    expect(shown()).toEqual({ wait: 2, other: 9 });
    expect(useDraftsStore().blueprintValues[ID]).toMatchObject({ base: { wait: 2 } });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(true);

    vi.mocked(saveBlueprintValues).mockResolvedValueOnce(SAVED);
    await save();
    expect(vi.mocked(saveBlueprintValues)).toHaveBeenLastCalledWith({
      entityId: ID,
      values: { wait: 2, other: 9 },
      base: { wait: 2 },
    });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });

  it("changed back to the old value while saving: that is the newer value", async () => {
    const { wrapper, set, shown, save, finish } = await startSaving();
    await save();
    await set("wait", 1);
    await finish();

    expect(shown()).toEqual({ wait: 1 });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(true);
  });

  it("a step deleted before sending is saved, one deleted since keeps „Rückgängig“", async () => {
    const { set, save, finish } = await startSaving();
    deleteStepIn("other");
    await save();
    expect(offers()).toBe(1);
    deleteStepIn("other");
    await set("other", 9);
    await finish();

    expect(offers()).toBe(1);
  });

  it("a refused save leaves „Rückgängig“ of a step deleted before", async () => {
    const { set, save } = await startSaving();
    deleteStepIn("other");
    vi.mocked(saveBlueprintValues).mockReset().mockRejectedValueOnce(new Error("refused"));
    await set("other", 9);
    await save();

    expect(offers()).toBe(1);
  });

  it("another tab and back while it saves: the saved values show, nothing is unsaved", async () => {
    const { wrapper, save, finish } = await startSaving();
    await save();
    wrapper.unmount();
    vi.mocked(fetchBlueprintValues).mockClear();
    const again = setUp();
    await flushPromises();
    // HA still has the values from before the save: they are not asked for, and not offered to save
    expect(vi.mocked(fetchBlueprintValues)).not.toHaveBeenCalled();
    expect(again.findComponent(SaveFooter).exists()).toBe(false);
    vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 2 }));
    await finish();

    expect(again.findComponent(RecipeView).props("values")).toEqual({ wait: 2 });
    expect(again.findComponent(SaveFooter).exists()).toBe(false);
  });

  it("another entry and back while it saves: an answer from before the save does not count", async () => {
    const { wrapper, shown, save, finish } = await startSaving();
    await save();
    await wrapper.setProps({ entry: { entityId: "automation.bad", name: "Bad" } as Entry });
    await flushPromises();
    await wrapper.setProps({ entry: { entityId: ID, name: "Flur" } as Entry });
    await flushPromises();
    vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 2 }));
    await finish();

    expect(shown()).toEqual({ wait: 2 });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });

  it("another entry opened meanwhile keeps its own values", async () => {
    const { wrapper, shown, save, finish } = await startSaving();
    await save();
    vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 50 }));
    await wrapper.setProps({ entry: { entityId: "automation.bad", name: "Bad" } as Entry });
    await flushPromises();
    await finish();

    expect(shown()).toEqual({ wait: 50 });
    expect(useDraftsStore().unsavedIds.size).toBe(0);
  });

  it("„Wert eintragen …“: a tile changed while it moves stays unsaved on the new version", async () => {
    moveToVersion.filling = FILLING;
    let endMove!: (isMoved: boolean) => void;
    moveToVersion.finish.mockReturnValueOnce(
      new Promise<boolean>((resolve) => (endMove = resolve)),
    );
    const { set, shown, save } = await startSaving();
    await save();
    await set("other", 9);
    moveToVersion.filling = null;
    vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 2 }));
    endMove(true);
    await flushPromises();

    expect(shown()).toEqual({ wait: 2, other: 9 });
    expect(useDraftsStore().blueprintValues[ID]).toMatchObject({ base: { wait: 2 } });
  });
});

describe("BlueprintValuesView: changed in Home Assistant meanwhile (0.17.3, Fund 65)", () => {
  const changedInHa = () => new ApiError("FLOW_CHANGED_IN_HA", 409, { params: { entityId: ID } });
  const footerNote = (wrapper: ReturnType<typeof setUp>) =>
    wrapper.findComponent(SaveFooter).props("note");

  it("HA's values changed: nothing saved, HA's load quietly, the edits stay, the save line says so", async () => {
    const wrapper = setUp();
    await flushPromises();
    wrapper.findComponent(RecipeView).vm.$emit("set-value", "wait", 2);
    await flushPromises();
    vi.mocked(saveBlueprintValues).mockRejectedValueOnce(changedInHa());
    vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 5 }));
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    // Sent with the values the edits started from
    expect(saveBlueprintValues).toHaveBeenCalledWith({
      entityId: ID,
      values: { wait: 2 },
      base: { wait: 1 },
    });
    expect(wrapper.findComponent(RecipeView).props("values")).toEqual({ wait: 2 });
    expect(footerNote(wrapper)).toBe(de.save.remoteChanged);
    expect(useToastStore().toasts.filter((toast) => toast.tone === "error")).toEqual([]);

    // Saving again overwrites what HA has now, on purpose
    vi.mocked(saveBlueprintValues).mockResolvedValueOnce(SAVED);
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(saveBlueprintValues).toHaveBeenLastCalledWith({
      entityId: ID,
      values: { wait: 2 },
      base: { wait: 5 },
    });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });

  it("HA's values cannot be read after the refusal: a toast with its text says it", async () => {
    const wrapper = setUp();
    await flushPromises();
    wrapper.findComponent(RecipeView).vm.$emit("set-value", "wait", 2);
    await flushPromises();
    vi.mocked(saveBlueprintValues).mockRejectedValueOnce(changedInHa());
    vi.mocked(fetchBlueprintValues).mockRejectedValue(new Error("offline"));
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    // The toast shows the text of the refusal (here without the catalog: its fallback)
    expect(useToastStore().toasts.filter((toast) => toast.tone === "error")).toHaveLength(1);
    expect(wrapper.findComponent(RecipeView).props("values")).toEqual({ wait: 2 });
  });

  // The rest of Fund 65: "Wert eintragen …" overwrote values changed in HA meanwhile, unseen
  it("„Wert eintragen …“: the same, nothing moved, the save line says so, saving again moves", async () => {
    moveToVersion.filling = FILLING;
    const wrapper = setUp();
    await flushPromises();
    wrapper.findComponent(RecipeView).vm.$emit("set-value", "wait", 2);
    await flushPromises();
    moveToVersion.finish.mockRejectedValueOnce(changedInHa());
    vi.mocked(fetchBlueprintValues).mockResolvedValue(storedWith({ wait: 5 }));
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(moveToVersion.finish).toHaveBeenCalledWith({ wait: 2 }, { wait: 1 });
    expect(wrapper.findComponent(RecipeView).props("values")).toEqual({ wait: 2 });
    expect(footerNote(wrapper)).toBe(de.save.remoteChanged);
    expect(useToastStore().toasts.filter((toast) => toast.tone === "error")).toEqual([]);

    moveToVersion.finish.mockResolvedValueOnce(true);
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(moveToVersion.finish).toHaveBeenLastCalledWith({ wait: 2 }, { wait: 5 });
  });

  it("„Wert eintragen …“ refused for another reason: a toast says why, the edits stay", async () => {
    moveToVersion.filling = FILLING;
    const wrapper = setUp();
    await flushPromises();
    wrapper.findComponent(RecipeView).vm.$emit("set-value", "wait", 2);
    await flushPromises();
    moveToVersion.finish.mockRejectedValueOnce(new Error("offline"));
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(useToastStore().toasts.filter((toast) => toast.tone === "error")).toHaveLength(1);
    expect(useDraftsStore().blueprintValues[ID]).toMatchObject({ value: { wait: 2 } });
  });
});

/** Fund 81: a version saved in another tab moved it onto a frozen copy; the values landed there. */
describe("BlueprintValuesView: saved on another version meanwhile (0.17.3, Fund 81)", () => {
  async function saveAnswered(saved: SavedValues) {
    const wrapper = setUp();
    await flushPromises();
    wrapper.findComponent(RecipeView).vm.$emit("set-value", "wait", 2);
    await flushPromises();
    vi.mocked(saveBlueprintValues).mockResolvedValueOnce(saved);
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    return useToastStore().toasts.map((toast) => toast.text);
  }

  it("the toast names the version the values landed on", async () => {
    const texts = await saveAnswered({ ...SAVED, path: "demo/hall_v1.yaml", version: 1 });
    expect(texts).toEqual(["„Flur“ gespeichert, auf Version 1."]);
  });

  it("saved where it was: the toast names the entry, as after saving a flow", async () => {
    const texts = await saveAnswered({ ...SAVED, version: 3 });
    expect(texts).toEqual(["„Flur“ in Home Assistant gespeichert"]);
  });
});
