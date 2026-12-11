// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe";
import de from "@/locales/de";
import type { BlueprintListRow, UpdatePlan } from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";

import { useOwnSave } from "../useOwnSave";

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

const plan: UpdatePlan = { rows: [], next: 3, outside: null, dropping: [] };

function draftWith(extra: Partial<OwnDraft> = {}): OwnDraft {
  return {
    target: { domain: "automation", path: row.path },
    base: recipe,
    recipe,
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    ...extra,
  } as OwnDraft;
}

function setup(draft: OwnDraft) {
  let save!: ReturnType<typeof useOwnSave>;
  const marked = ref<string | null>("a");
  const Host = defineComponent({
    setup() {
      save = useOwnSave({
        ownDraft: computed(() => draft),
        row: computed(() => row),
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
    });
    expect(marked.value).toBeNull();
  });
});
