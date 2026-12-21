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

describe("a trigger formula reading a name HA does not know there is never saved (0.17.3, Fund 86)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchRunning).mockClear();
  });

  const unknownName = { name: "nobody_knows", path: "triggers.0", kind: "template" };
  const said =
    "Der Auslöser „Template“ liest „nobody_knows“. Das kennt Home Assistant beim Auslösen nicht, so würde die Automation nie starten.";

  it("without a dialog: the click saves nothing and the save line says why", async () => {
    const empty = { ...remembered, users: [] } as unknown as BlueprintListRow;
    const { save, saved } = setup(empty, { ...plan([]), unknownName });

    await save.askSave();
    await flushPromises();
    expect(saved).not.toHaveBeenCalled();
    expect(save.blockedBy.value).toBe(said);
  });

  it("with automations on it: no dialog that says „Passt“, the save line says why", async () => {
    const { save, saved } = setup(remembered, {
      ...plan([planRow("automation.flur")]),
      unknownName,
    });

    await save.askSave();
    await flushPromises();
    expect(save.saving.value).toBeNull();
    expect(saved).not.toHaveBeenCalled();
    expect(save.blockedBy.value).toBe(said);
  });
});
