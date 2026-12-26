// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import type { BlueprintListRow } from "@/services/blueprintsService";
import type { UpdatePlan } from "@/types/ownPlan";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";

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

const used = {
  domain: "automation",
  path: "homeace/licht.yaml",
  users: ["automation.flur", "automation.kueche"],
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

function setup() {
  const own = useOwnBlueprintStore();
  const asked = vi
    .spyOn(own, "plan")
    .mockResolvedValue(plan([planRow("automation.flur"), planRow("automation.kueche")]));
  const saved = vi.spyOn(own, "save");
  vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
  vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
  let save!: ReturnType<typeof useOwnSave>;
  const Host = defineComponent({
    setup() {
      save = useOwnSave({
        ownDraft: computed(() => draft),
        row: computed(() => used),
        currentNumber: computed(() => 2),
        marked: ref(null),
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { save, saved, asked };
}

describe("the dialog 'Für welche Automationen …' after a save that failed (Session 146, point 3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("stays open with the very rows it showed when Home Assistant was away; a second click saves", async () => {
    const { save, saved } = setup();
    await save.askSave();
    await flushPromises();
    const shown = save.saving.value;
    expect(shown?.rows).toHaveLength(2);

    saved.mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));
    await save.saveDraft(["automation.flur"], []);
    await flushPromises();

    // The same object: the dialog's rows did not change, so its ticks stay as set
    expect(save.saving.value).toBe(shown);
    expect(useToastStore().toasts.at(-1)?.tone).toBe("error");

    saved.mockResolvedValueOnce(undefined as never);
    await save.saveDraft(["automation.flur"], []);

    expect(saved).toHaveBeenCalledTimes(2);
    expect(saved).toHaveBeenLastCalledWith(expect.anything(), {
      stayOn: ["automation.kueche"],
      note: expect.any(String),
      allowDrop: [],
      allowUnreadable: false,
    });
    expect(save.saving.value).toBeNull();
  });

  it("stays open and reads its rows again when the file or its users changed since the plan", async () => {
    const { save, saved, asked } = setup();
    await save.askSave();
    await flushPromises();

    // Meanwhile a third automation runs on the file: the server refuses, the dialog shows it
    asked.mockResolvedValue(
      plan([planRow("automation.flur"), planRow("automation.kueche"), planRow("automation.bad")]),
    );
    saved.mockRejectedValueOnce(new ApiError("BLUEPRINT_ON_OTHER_VERSION", 409));
    await save.saveDraft(["automation.flur"], []);
    await flushPromises();

    expect(save.saving.value?.rows?.map((item) => item.entityId)).toEqual([
      "automation.flur",
      "automation.kueche",
      "automation.bad",
    ]);
  });

  it("a save without the dialog opens none after a failure", async () => {
    const { save, saved } = setup();
    saved.mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));

    await save.saveDraft([], []);
    await flushPromises();

    expect(save.saving.value).toBeNull();
    expect(useToastStore().toasts.at(-1)?.tone).toBe("error");
  });
});
