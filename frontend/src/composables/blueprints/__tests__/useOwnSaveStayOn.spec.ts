// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { fetchRunning, type BlueprintListRow } from "@/services/blueprintsService";
import { startPicks } from "@/utils/blueprints/versionTargets";
import type { UpdatePlan } from "@/types/ownPlan";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";

import { useOwnSave } from "../useOwnSave";

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchRunning: vi.fn<() => Promise<string[]>>(() => Promise.resolve([])),
  };
});

const recipe = {
  domain: "automation",
  name: "Licht",
  description: "",
  author: "",
  sourceUrl: "",
  ingredients: [],
  sections: [],
  flow: {},
} as unknown as Recipe;

const draft = {
  target: { domain: "automation", path: "homeace/licht.yaml" },
  base: recipe,
  recipe: { ...recipe, name: "Licht 2" },
  was: {},
  fallbacks: {},
  missing: [],
  ops: [],
  baseHash: "hash-2",
} as unknown as OwnDraft;

/** The list as this tab read it: "Flur" on the main file, "Küche" not (yet). */
const remembered = {
  domain: "automation",
  path: "homeace/licht.yaml",
  users: ["automation.flur"],
  older: [],
} as unknown as BlueprintListRow;

const planRow = (entityId: string) => ({ entityId, missing: [], unused: [] });
const plan = (rows: UpdatePlan["rows"]): UpdatePlan => ({
  rows,
  next: 3,
  outside: null,
  dropping: [],
  current: 2,
  currentRecipe: recipe,
  fileHash: "hash-2",
  isUnreadable: false,
});

function setup(shown: BlueprintListRow, answer: UpdatePlan) {
  const own = useOwnBlueprintStore();
  vi.spyOn(own, "plan").mockResolvedValue(answer);
  const saved = vi.spyOn(own, "save").mockResolvedValue(undefined as never);
  vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
  vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
  let save!: ReturnType<typeof useOwnSave>;
  const Host = defineComponent({
    setup() {
      save = useOwnSave({
        ownDraft: computed(() => draft),
        row: computed(() => shown),
        currentNumber: computed(() => 2),
        marked: ref(null),
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { save, saved };
}

describe("who stays on the version so far comes from the plan, not the list (review 16.12., 5)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchRunning).mockClear();
  });

  it("an automation a second tab moved onto the main file is a row and stays when not picked", async () => {
    const { save, saved } = setup(
      remembered,
      plan([planRow("automation.flur"), planRow("automation.kueche")]),
    );

    await save.askSave();
    await flushPromises();
    expect(save.saving.value?.rows?.map((item) => item.entityId)).toEqual([
      "automation.flur",
      "automation.kueche",
    ]);
    expect(fetchRunning).toHaveBeenCalledWith(["automation.flur", "automation.kueche"]);

    await save.saveDraft(["automation.flur"], []);

    expect(saved).toHaveBeenCalledWith(expect.anything(), {
      stayOn: ["automation.kueche"],
      note: expect.any(String),
      allowDrop: [],
      allowUnreadable: false,
    });
  });

  it("the list knew nobody, the plan does: the dialog asks instead of saving at once", async () => {
    const empty = { ...remembered, users: [] } as unknown as BlueprintListRow;
    const { save, saved } = setup(empty, plan([planRow("automation.kueche")]));

    await save.askSave();
    await flushPromises();

    expect(saved).not.toHaveBeenCalled();
    expect(save.saving.value?.rows?.map((item) => item.entityId)).toEqual(["automation.kueche"]);
  });

  it("one the list knew that left the main file meanwhile is not sent as staying", async () => {
    const { save, saved } = setup(remembered, plan([planRow("automation.kueche")]));

    await save.askSave();
    await flushPromises();
    await save.saveDraft([], []);

    expect(saved).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        stayOn: ["automation.kueche"],
      }),
    );
  });

  it("one another window moved to a copy meanwhile: the plan is asked again (finding 19)", async () => {
    const { save, saved } = setup(remembered, plan([planRow("automation.flur")]));
    saved.mockRejectedValueOnce(new ApiError("BLUEPRINT_ON_OTHER_VERSION", 409));
    await save.askSave();
    await flushPromises();
    const asked = vi.mocked(useOwnBlueprintStore().plan).mock.calls.length;

    await save.saveDraft([], []);
    await flushPromises();

    expect(vi.mocked(useOwnBlueprintStore().plan).mock.calls.length).toBe(asked + 1);
  });

  it("never saves from a dialog whose rows are not there yet", async () => {
    const { save, saved } = setup(remembered, plan([planRow("automation.flur")]));
    save.saving.value = {
      number: 3,
      from: 2,
      changes: null,
      rows: null,
      notices: [],
      dropping: [],
    };

    await save.saveDraft([], []);

    expect(saved).not.toHaveBeenCalled();
  });

  it("the dialog asks HA about each automation; one that stands still is not sent as staying (0.17.2, Fund 74)", async () => {
    const stuck = { ...planRow("automation.flur"), stuck: "conditions: no", refusal: null };
    const { save, saved } = setup(remembered, plan([stuck, planRow("automation.kueche")]));

    await save.askSave();
    await flushPromises();
    const picked = startPicks(save.saving.value?.rows ?? []);
    expect(vi.mocked(useOwnBlueprintStore().plan).mock.lastCall?.[2]).toBe(true);
    expect(picked).toContain("automation.flur");

    await save.saveDraft(["automation.flur"], []);
    expect(saved).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ stayOn: ["automation.kueche"] }),
    );
  });
});
