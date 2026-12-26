// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import { emptyRecipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { planOwnVersion, saveOwnBlueprint } from "@/services/blueprintsService";
import type { UpdatePlan } from "@/types/ownPlan";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";

import { useOwnSave } from "../useOwnSave";

vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<object>()),
  planOwnVersion: vi.fn<() => Promise<unknown>>(),
  saveOwnBlueprint: vi.fn<() => Promise<unknown>>(),
}));
/** The main file as Home Assistant has it now. */
const inHa = vi.hoisted(() => ({ hash: "hash 1" }));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    load: () => Promise.resolve(),
    read: () => Promise.resolve(),
    readOf: () => ({ status: "ok", view: { fileHash: inHa.hash } }),
  }),
}));

const HALL = { domain: "automation", path: "homeace/hall.yaml" } as const;
const recipe = { ...emptyRecipe("automation"), name: "Hall" };
/** What the plan answers: the file's state when it was asked. */
const planNow = (): UpdatePlan => ({
  rows: [],
  next: 3,
  outside: null,
  dropping: [],
  current: 2,
  currentRecipe: recipe,
  fileHash: inHa.hash,
  isUnreadable: false,
});

/** The page of an own blueprint with one change, its plan asked and answered. */
async function setUp() {
  const own = useOwnBlueprintStore();
  vi.spyOn(useBlueprintVersionsStore(), "load").mockResolvedValue(undefined as never);
  vi.spyOn(useCheckupStore(), "load").mockResolvedValue(undefined as never);
  const draft = own.draftFor(HALL, recipe, inHa.hash);
  own.editIdentity(draft, "author", "Anna");
  let save!: ReturnType<typeof useOwnSave>;
  const Host = defineComponent({
    setup() {
      save = useOwnSave({
        ownDraft: computed(() => draft),
        row: computed(() => ({ ...HALL, users: [], older: [] }) as unknown as BlueprintListRow),
        currentNumber: computed(() => 2),
        marked: ref(null),
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await vi.advanceTimersByTimeAsync(1000);
  expect(planOwnVersion).toHaveBeenCalled();

  let answer!: () => void;
  vi.mocked(saveOwnBlueprint).mockReturnValueOnce(
    new Promise((resolve) => (answer = () => resolve({} as never))),
  );
  return {
    own,
    draft,
    note: () => save.hasRemoteChange.value,
    notices: () => save.footerNotices.value,
    async startSaving() {
      void save.saveDraft([], []);
      await vi.advanceTimersByTimeAsync(10);
    },
    async finish() {
      answer();
      await vi.advanceTimersByTimeAsync(10);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  inHa.hash = "hash 1";
  vi.mocked(saveOwnBlueprint).mockReset();
  vi.mocked(planOwnVersion)
    .mockReset()
    .mockImplementation(() => Promise.resolve(planNow()));
});
afterEach(() => vi.useRealTimers());

/** Counter-review Session 123, finding 3: the own save looked like a change by someone else. */
describe("the own save is never a change in Home Assistant (0.17.1)", () => {
  it("changed on while saving: no note right after, with the answer from before the save", async () => {
    const t = await setUp();
    await t.startSaving();
    t.own.editIdentity(t.draft, "name", "Hall at night");
    inHa.hash = "hash 2";
    await t.finish();

    expect(t.draft.baseHash).toBe("hash 2");
    expect(t.note()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.note()).toBe(false);
  });

  it("Home Assistant has the new file already while the save still runs: no note either", async () => {
    const t = await setUp();
    await t.startSaving();
    inHa.hash = "hash 2";
    t.own.editIdentity(t.draft, "name", "Hall at night");
    await vi.advanceTimersByTimeAsync(2000);

    expect(t.note()).toBe(false);
    expect(t.notices()).toEqual([]);
    await t.finish();
    expect(t.note()).toBe(false);
  });

  it("a plan asked before the save that answers after it says nothing", async () => {
    const t = await setUp();
    let late!: () => void;
    const before = planNow();
    vi.mocked(planOwnVersion).mockReturnValueOnce(
      new Promise((resolve) => (late = () => resolve(before))),
    );
    t.own.editIdentity(t.draft, "description", "With light");
    await vi.advanceTimersByTimeAsync(1000);
    await t.startSaving();
    t.own.editIdentity(t.draft, "name", "Hall at night");
    inHa.hash = "hash 2";
    await t.finish();
    late();
    await vi.advanceTimersByTimeAsync(10);

    expect(t.note()).toBe(false);
  });

  it("someone else's change after the save shows as before", async () => {
    const t = await setUp();
    await t.startSaving();
    t.own.editIdentity(t.draft, "name", "Hall at night");
    inHa.hash = "hash 2";
    await t.finish();
    inHa.hash = "someone else's";
    await vi.advanceTimersByTimeAsync(1000);

    expect(t.note()).toBe(true);
  });
});
