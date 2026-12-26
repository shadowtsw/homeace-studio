// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { BlueprintListRow } from "@/services/blueprintsService";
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

const row = {
  domain: "automation",
  path: "homeace/licht.yaml",
  users: [],
  older: [],
} as unknown as BlueprintListRow;

const plan: UpdatePlan = {
  rows: [],
  next: 3,
  outside: null,
  dropping: [],
  current: 2,
  currentRecipe: recipe,
  fileHash: "hash-2",
  isUnreadable: false,
};

function draftWith(extra: Partial<OwnDraft> = {}): OwnDraft {
  return {
    target: { domain: "automation", path: row.path },
    base: recipe,
    recipe,
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    baseHash: "hash-2",
    ...extra,
  } as OwnDraft;
}

function setup(draft: OwnDraft, shown: BlueprintListRow = row) {
  let save!: ReturnType<typeof useOwnSave>;
  const marked = ref<string | null>("a");
  const Host = defineComponent({
    setup() {
      save = useOwnSave({
        ownDraft: computed(() => draft),
        row: computed(() => shown),
        currentNumber: computed(() => 2),
        marked,
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { save, marked };
}

describe("useOwnSave", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("names a version brought back on the save line", () => {
    const { save } = setup(draftWith({ restoredFrom: 2 }));
    expect(save.saveLabel.value).toBe("Version 2 zurückgeholt");
    expect(save.changesNote.value).toBe("Version 2 zurückgeholt");
    expect(save.blockedBy.value).toBeNull();
  });

  it("holds saving back while a fixed value has none", () => {
    const { save } = setup(draftWith({ missing: ["flow.0.data"] }));
    expect(save.blockedBy.value).not.toBeNull();
  });

  it("saves right away without automations on it once nothing new is to be said", async () => {
    const own = useOwnBlueprintStore();
    vi.spyOn(own, "plan").mockResolvedValue(plan);
    const saved = vi.spyOn(own, "save").mockResolvedValue(undefined as never);
    vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
    vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
    const { save, marked } = setup(draftWith({ restoredFrom: 2 }));

    await save.askSave();
    await flushPromises();

    expect(save.saving.value).toBeNull();
    expect(saved).toHaveBeenCalledWith(expect.anything(), {
      stayOn: [],
      note: "Version 2 zurückgeholt",
      allowDrop: [],
      allowUnreadable: false,
    });
    expect(marked.value).toBeNull();
  });

  it("an ingredient marked while it is saved stays marked: its window shows its places", async () => {
    const own = useOwnBlueprintStore();
    vi.spyOn(own, "plan").mockResolvedValue(plan);
    let answer!: (unchanged: number | null) => void;
    vi.spyOn(own, "save").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
    vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
    const { save, marked } = setup(draftWith({ restoredFrom: 2 }));

    const saving = save.askSave();
    await flushPromises();
    expect(marked.value).toBeNull();
    marked.value = "b";
    answer(null);
    await saving;

    expect(marked.value).toBe("b");
  });

  it("says the file changed meanwhile before saving over it; the next click saves (R36-1)", async () => {
    const own = useOwnBlueprintStore();
    // Changed outside HomeAce since the draft started: the file has another hash now
    vi.spyOn(own, "plan").mockResolvedValue({ ...plan, fileHash: "hash-outside" });
    const saved = vi.spyOn(own, "save").mockResolvedValue(undefined as never);
    vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
    vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
    const { save } = setup(draftWith({ restoredFrom: 2 }));
    expect(save.hasRemoteChange.value).toBe(false);

    await save.askSave();
    await flushPromises();

    expect(save.hasRemoteChange.value).toBe(true);
    // The save line's own note says it, not a notice above it
    expect(save.footerNotices.value).toEqual([]);
    expect(saved).not.toHaveBeenCalled();

    await save.askSave();
    await flushPromises();
    expect(saved).toHaveBeenCalledOnce();
  });

  it("says nothing for a draft started from what the file holds", async () => {
    const own = useOwnBlueprintStore();
    vi.spyOn(own, "plan").mockResolvedValue(plan);
    vi.spyOn(own, "save").mockResolvedValue(undefined as never);
    vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
    vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
    const { save } = setup(draftWith({ restoredFrom: 2 }));

    await save.askSave();
    await flushPromises();

    expect(save.hasRemoteChange.value).toBe(false);
  });

  it("names the version a second tab saved and what changes against it (R36-2)", async () => {
    const own = useOwnBlueprintStore();
    const used = { ...row, users: ["automation.flur"] } as BlueprintListRow;
    // The draft started on version 4 (mode "Ignorieren"); a second tab saved version 5 "Einreihen"
    const saved5 = { ...recipe, flow: { mode: "queued" } } as Recipe;
    vi.spyOn(own, "plan").mockResolvedValue({
      ...plan,
      rows: [{ entityId: "automation.flur", missing: [], unused: [] }],
      next: 6,
      current: 5,
      currentRecipe: saved5,
      fileHash: "hash-5",
    });
    const draft = draftWith({
      baseHash: "hash-4",
      recipe: { ...recipe, flow: { mode: "parallel" } } as Recipe,
    });
    const { save } = setup(draft, used);

    await save.askSave();
    await flushPromises();

    expect(save.saving.value?.number).toBe(6);
    expect(save.saving.value?.from).toBe(5);
    expect(save.saving.value?.changes).toEqual(["Modus: Einreihen → Parallel"]);
    expect(save.saving.value?.notices.map((notice) => notice.kind)).toEqual(["behind"]);
  });

  it("keeps the save line's words in the dialog while the file is what the draft started from", async () => {
    const own = useOwnBlueprintStore();
    const used = { ...row, users: ["automation.flur"] } as BlueprintListRow;
    vi.spyOn(own, "plan").mockResolvedValue({
      ...plan,
      rows: [{ entityId: "automation.flur", missing: [], unused: [] }],
    });
    const { save } = setup(draftWith({ restoredFrom: 2 }), used);

    await save.askSave();
    await flushPromises();

    expect([save.saving.value?.from, save.saving.value?.changes]).toEqual([2, null]);
  });
});
