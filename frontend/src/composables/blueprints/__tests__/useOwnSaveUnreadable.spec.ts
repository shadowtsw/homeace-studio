// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { fetchRunning, type BlueprintListRow } from "@/services/blueprintsService";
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

/** The list as this tab read it. */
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

describe("a file broken outside HomeAce is overwritten only once said (review 16.12., 16)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchRunning).mockClear();
  });

  const broken = (rows: UpdatePlan["rows"]) => ({ ...plan(rows), isUnreadable: true });

  it("without a dialog: the first click shows the notice above the save line, the next saves", async () => {
    const empty = { ...remembered, users: [] } as unknown as BlueprintListRow;
    const { save, saved } = setup(empty, broken([]));

    await save.askSave();
    await flushPromises();
    expect(saved).not.toHaveBeenCalled();
    expect(save.footerNotices.value.map((notice) => notice.text)).toContain(
      de.blueprints.versions.outsideUnreadable,
    );

    await save.askSave();
    await flushPromises();
    expect(saved).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ allowUnreadable: true }),
    );
  });

  it("with the dialog: it says so, and saving confirms the overwrite", async () => {
    const { save, saved } = setup(remembered, broken([planRow("automation.flur")]));

    await save.askSave();
    await flushPromises();
    expect(save.saving.value?.notices.map((notice) => notice.kind)).toContain("unreadable");
    await save.saveDraft(["automation.flur"], []);
    expect(saved).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ allowUnreadable: true }),
    );
  });

  it("broken in another tab while the dialog is open: saving confirms no overwrite (counter-review G7)", async () => {
    const { save, saved } = setup(remembered, plan([planRow("automation.flur")]));
    await save.askSave();
    await flushPromises();
    expect(save.saving.value?.notices).toEqual([]);

    // The file breaks in HA's file editor; back on the tab the preview is asked again
    vi.spyOn(useOwnBlueprintStore(), "plan").mockResolvedValue(
      broken([planRow("automation.flur")]),
    );
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      await flushPromises();
    }
    expect(useOwnBlueprintStore().plan).toHaveBeenCalled();

    await save.saveDraft(["automation.flur"], []);
    expect(saved).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ allowUnreadable: false }),
    );
  });

  it("a file as HomeAce wrote it: no notice, no overwrite confirmed", async () => {
    const { save, saved } = setup(remembered, plan([planRow("automation.flur")]));

    await save.askSave();
    await flushPromises();
    expect(save.saving.value?.notices).toEqual([]);
    await save.saveDraft(["automation.flur"], []);
    expect(saved).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ allowUnreadable: false }),
    );
  });
});
