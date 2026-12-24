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
import { useBlueprintsStore } from "@/stores/blueprintsStore";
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
  baseHash: "hash-3",
} as unknown as OwnDraft;

const used = {
  domain: "automation",
  path: "homeace/licht.yaml",
  users: ["automation.flur"],
  older: [],
} as unknown as BlueprintListRow;
const unused = { ...used, users: [] } as unknown as BlueprintListRow;

const planRow = (entityId: string) => ({ entityId, missing: [], unused: [] });
/** The plan of the server: version 3 holds this recipe and note already, or `unchanged` null. */
const plan = (rows: UpdatePlan["rows"], unchanged: number | null = 3): UpdatePlan => ({
  rows,
  next: unchanged ?? 4,
  outside: null,
  dropping: [],
  unchanged,
  current: 3,
  currentRecipe: recipe,
  fileHash: "hash-3",
  isUnreadable: false,
});

const NOTICE = "Keine Änderung seit Version 3. Speichern legt keine neue Version an.";
const ALREADY = "Schon als Version 3 gespeichert.";

function setup(shown: BlueprintListRow, answer: UpdatePlan, shownDraft: OwnDraft = draft) {
  const own = useOwnBlueprintStore();
  vi.spyOn(own, "plan").mockResolvedValue(answer);
  const saved = vi.spyOn(own, "save").mockResolvedValue(answer.unchanged ?? null);
  const reread = vi
    .spyOn(useBlueprintVersionsStore(), "load")
    .mockResolvedValue(undefined as never);
  const readFile = vi.spyOn(useBlueprintsStore(), "read").mockResolvedValue(undefined as never);
  vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
  let save!: ReturnType<typeof useOwnSave>;
  const Host = defineComponent({
    setup() {
      save = useOwnSave({
        ownDraft: computed(() => shownDraft),
        row: computed(() => shown),
        currentNumber: computed(() => 3),
        marked: ref(null),
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { save, saved, reread, readFile };
}

const lastToast = () => useToastStore().toasts.at(-1)?.text;
const noticeTexts = (save: ReturnType<typeof useOwnSave>) =>
  save.footerNotices.value.map((notice) => notice.text);

describe("the same save again names no new version (0.17.3, Fund 3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("without a dialog: the first click shows it above the save line, the next saves and says so", async () => {
    const { save, saved } = setup(unused, plan([]));

    await save.askSave();
    await flushPromises();
    expect(saved).not.toHaveBeenCalled();
    expect(noticeTexts(save)).toEqual([NOTICE]);

    await save.askSave();
    await flushPromises();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(lastToast()).toBe(ALREADY);
  });

  it("with automations on it: no dialog that names version 4, nobody stays, saving stays allowed", async () => {
    const { save, saved } = setup(used, plan([planRow("automation.flur")]));

    await save.askSave();
    await flushPromises();
    expect(save.saving.value).toBeNull();
    expect(saved).not.toHaveBeenCalled();
    expect(noticeTexts(save)).toEqual([NOTICE]);
    expect(save.blockedBy.value).toBeNull();

    await save.askSave();
    await flushPromises();
    expect(save.saving.value).toBeNull();
    expect(saved).toHaveBeenCalledWith(expect.anything(), {
      stayOn: [],
      note: expect.any(String),
      allowDrop: [],
      allowUnreadable: false,
    });
    expect(lastToast()).toBe(ALREADY);
  });

  it("a dialog still open after a lost answer: the server's word decides the toast", async () => {
    const { save, saved } = setup(used, plan([planRow("automation.flur")], null));
    await save.askSave();
    await flushPromises();
    expect(save.saving.value?.number).toBe(4);

    // The first click was saved as version 4, its answer got lost; the second adds none
    saved.mockResolvedValueOnce(4);
    await save.saveDraft(["automation.flur"], []);
    await flushPromises();
    expect(lastToast()).toBe("Schon als Version 4 gespeichert.");
  });

  it("no „Inzwischen in Home Assistant geändert“ when the file holds the draft already", async () => {
    // The draft still stands on version 2; the answer of its save as version 3 got lost
    const before = { ...draft, baseHash: "hash-2" } as OwnDraft;
    const { save } = setup(unused, plan([]), before);

    await save.askSave();
    await flushPromises();
    expect(save.hasRemoteChange.value).toBe(false);
    expect(noticeTexts(save)).toEqual([NOTICE]);

    // Another state in the file: said as before
    setActivePinia(createPinia());
    const other = setup(unused, plan([], null), before).save;
    await other.askSave();
    await flushPromises();
    expect(other.hasRemoteChange.value).toBe(true);
  });

  it("the head reads the versions and the file once the plan names a newer one than it shows", async () => {
    const { save, reread, readFile } = setup(unused, {
      ...plan([]),
      unchanged: 4,
      next: 4,
      current: 4,
    });

    await save.askSave();
    await flushPromises();
    expect(reread).toHaveBeenCalledWith(unused);
    // The file too, as after every save: else the tab "Versionen" says it was changed outside
    expect(readFile).toHaveBeenCalledWith(unused, { force: true });
  });

  it("the head reads nothing when it shows that version already", async () => {
    const { save, reread, readFile } = setup(unused, plan([]));

    await save.askSave();
    await flushPromises();
    expect(reread).not.toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalled();
  });

  it("a real change says what it always said", async () => {
    const { save } = setup(unused, plan([], null));

    await save.askSave();
    await flushPromises();
    expect(noticeTexts(save)).toEqual([]);
    expect(lastToast()).toBe("Blueprint gespeichert.");
  });
});
