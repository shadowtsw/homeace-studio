// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { DeviceWords } from "@/types/editor";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(() => Promise.resolve({})),
  };
});

/**
 * A place for own steps with steps as its default (0.17-Fund 15, C). The app hands RecipeView the
 * recipe of a draft in a store, a reactive object; the core copies with structuredClone, which
 * refuses a reactive one (lab 14.12.: the place's menu stayed empty, switching over did nothing).
 */
function recipeWithDefault(): Recipe {
  const place = {
    key: "taste_1_kurz",
    name: "Taste 1 kurz",
    description: "",
    selector: { kind: "action", options: {} },
    field: "slot",
    role: "optional",
    default: [{ event: "homeace_probe_a" }, { event: "homeace_probe_b" }],
    section: null,
  } as unknown as Ingredient;
  return reactive({
    domain: "automation",
    ingredients: [place],
    sections: [],
    flow: {
      triggers: [{ trigger: "event", event_type: "probe" }],
      conditions: [],
      actions: [{ sequence: { "!input": "taste_1_kurz" } }],
    },
  }) as unknown as Recipe;
}

describe("a place with steps as its default, from a reactive recipe (0.17-Fund 15)", () => {
  const errors: unknown[] = [];
  beforeEach(() => {
    setActivePinia(createPinia());
    errors.length = 0;
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("says „Leer gelassen: …“ while filling in, without an error", async () => {
    const wrapper = mount(RecipeView, {
      props: {
        recipe: recipeWithDefault(),
        flowId: "blueprint:automation:homeace/taste.yaml",
        isTechnicalDetailsVisible: false,
        values: {},
        isFilling: true,
      },
      attachTo: document.body,
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        config: { errorHandler: (error) => errors.push(error) },
      },
    });
    await flushPromises();

    expect(errors).toEqual([]);
    expect(wrapper.text()).toContain("Leer gelassen: „");
  });
});
