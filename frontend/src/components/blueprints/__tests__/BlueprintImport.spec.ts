// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { BlueprintListRow, ImportPreview, ReservedFolder } from "@/services/blueprintsService";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EditorCatalog } from "@/types/editor";

import BlueprintImport from "../BlueprintImport.vue";

// The note on a newer HA reads HA's version from the editor's catalog; nothing goes out
vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  };
});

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

describe("BlueprintImport: help for the link behind Import Blueprint (owner 11.12., variant A)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  function mountStart() {
    return mount(BlueprintImport, {
      props: { isTechnicalDetailsVisible: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { RecipeView: true, ConfirmDialog: true },
      },
    });
  }

  it("stands between the hint and the field on the start page", () => {
    const card = mountStart().find("[data-import-card]").element;
    const order = [".blueprint-import__hint", "[data-import-help]", "[data-import-input]"].map(
      (selector) => [...card.querySelectorAll("*")].indexOf(card.querySelector(selector)!),
    );

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("says it in a sentence; the sketch is hidden from screen readers and is no picture", () => {
    const help = mountStart().find("[data-import-help]");

    expect(help.find("[data-import-help-text]").text()).toBe(
      "Steht im Forum oder auf GitHub ein Knopf „Import Blueprint“: Rechtsklick darauf → „Link kopieren“ (am Handy: lange drücken), dann hier einfügen.",
    );
    expect(help.find(".import-help__sketch").attributes("aria-hidden")).toBe("true");
    expect(help.find(".import-help__item--on").text()).toBe("Link kopieren");
    expect(help.find("img").exists()).toBe(false);
    expect(help.find("button").exists()).toBe(false);
  });

  it("is gone on the preview", () => {
    expect(mountWith(previewBy("frenck")).find("[data-import-help]").exists()).toBe(false);
  });
});

describe("BlueprintImport: named like an own blueprint (review finding R36-13)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const own = (name: string, domain: "automation" | "script" = "automation") =>
    ({
      domain,
      path: "homeace/motion_light.yaml",
      name,
      description: "",
      author: "",
      sourceUrl: "",
      inputCount: 0,
      isOwn: true,
      error: null,
      users: [],
    }) as BlueprintListRow;

  const preview = (): ImportPreview => {
    const base = previewBy("");
    return base.isOk ? { ...base, recipe: { ...base.recipe, domain: "automation" } } : base;
  };

  it("says an own blueprint has the same name, without offering to replace it", () => {
    useBlueprintsStore().allRows = [own("Motion Light")];
    const wrapper = mountWith(preview());

    const block = wrapper.find("[data-import-exists]");
    expect(block.text()).toContain("Gibt es schon.");
    expect(block.find("[data-import-own-same-name]").text()).toContain(
      "Eine eigene Blueprint heißt genauso.",
    );
    expect(block.text()).not.toContain("Als Kopie gespeichert");
    expect(wrapper.find("[data-import-replace]").exists()).toBe(false);
    expect(wrapper.find("[data-import-save]").exists()).toBe(true);
  });

  it("says nothing for an own blueprint of the other kind", () => {
    useBlueprintsStore().allRows = [own("Motion light", "script")];
    const wrapper = mountWith(preview());

    expect(wrapper.find("[data-import-exists]").exists()).toBe(false);
  });
});

describe("BlueprintImport: a blueprint for a newer Home Assistant (0.17.0, Fund 27)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  function withHa(haVersion: string, minVersion: string) {
    useSettingsStore().locale = "de";
    useEditorStore().catalogs = { de: { haVersion } as unknown as EditorCatalog };
    const preview = previewBy("frenck");
    const recipe = { name: "Motion light", author: "frenck", ingredients: [], minVersion };
    return mountWith({ ...preview, recipe: recipe as unknown as Recipe } as ImportPreview);
  }

  it("says so in the preview before saving, and saving stays possible", () => {
    const wrapper = withHa("2025.8.0", "2026.4.0");
    expect(wrapper.get("[data-newer-ha]").text()).toContain("Braucht eine neuere Home Assistant.");
    expect(wrapper.get("[data-import-save]").attributes("disabled")).toBeUndefined();
  });

  it("says nothing when the running HA is new enough", () => {
    expect(withHa("2026.12.2", "2026.4.0").find("[data-newer-ha]").exists()).toBe(false);
  });
});

describe("BlueprintImport: texts without HTML tags (review 16.12., finding 13 v2)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says before saving that names and descriptions lost their HTML tags", () => {
    const base = previewBy("");
    const cut = { count: 2, before: "Lux < 30 <b>und</b> mehr", after: "Lux < 30 und mehr" };
    const wrapper = mountWith(base.isOk ? { ...base, text: { ...base.text, cut } } : base);

    const note = wrapper.find("[data-import-cut]");
    expect(note.text()).toContain("Ohne HTML-Tags.");
    expect(note.text()).toContain("hier in 2 Texten.");
    expect(note.text()).toContain("„Lux < 30 <b>und</b> mehr“ zu „Lux < 30 und mehr“");
    // Shown as text, never as markup
    expect(note.findAll("b")).toHaveLength(1);
    expect(note.find("b").text()).toBe("Ohne HTML-Tags.");
  });

  it("says nothing when no text lost a part", () => {
    expect(mountWith(previewBy("")).find("[data-import-cut]").exists()).toBe(false);
  });
});
