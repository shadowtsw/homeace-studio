// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe";
import de from "@/locales/de";
import type { ImportPreview, ReservedFolder } from "@/services/blueprintsService";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";

import BlueprintImport from "../BlueprintImport.vue";

const previewBy = (author: string, reservedFolder?: ReservedFolder): ImportPreview => ({
  isOk: true,
  recipe: { name: "Motion light", author, ingredients: [] } as unknown as Recipe,
  text: { name: "Motion light", description: "" } as never,
  actions: {} as never,
  looks: [],
  suggestedPath: "imported/motion_light.yaml",
  exists: false,
  ...(reservedFolder === undefined ? {} : { reservedFolder }),
});

function mountWith(preview: ImportPreview) {
  const store = useBlueprintImportStore();
  store.stage = "preview";
  store.preview = preview;
  return mount(BlueprintImport, {
    props: { isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { RecipeView: true, ConfirmDialog: true },
    },
  });
}

describe("BlueprintImport: folders not for imports (review 0.17, point 6)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says before saving that an author named homeassistant goes to imported", () => {
    const wrapper = mountWith(previewBy("homeassistant", "homeassistant"));

    const block = wrapper.find("[data-import-reserved='homeassistant']");
    expect(block.text()).toContain("Ordner von Home Assistant.");
    expect(block.text()).toContain("„homeassistant“");
    expect(block.text()).toContain("ersetzt keine Blueprint von Home Assistant");
  });

  it("says the same for the folder of own blueprints", () => {
    const wrapper = mountWith(previewBy("HomeAce", "homeace"));

    const block = wrapper.find("[data-import-reserved='homeace']");
    expect(block.text()).toContain("Ordner für eigene Blueprints.");
    expect(block.text()).toContain("„HomeAce“");
  });

  it("shows no block for any other author", () => {
    const wrapper = mountWith(previewBy("frenck"));

    expect(wrapper.find("[data-import-reserved]").exists()).toBe(false);
  });
});
