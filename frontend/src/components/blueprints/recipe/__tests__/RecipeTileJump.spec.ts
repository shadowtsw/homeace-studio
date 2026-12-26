// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { TILE_PLACES } from "@/composables/blueprints/recipeMarks";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import RecipeTile from "../RecipeTile.vue";

const ingredient = {
  key: "temp",
  name: "Temperatur",
  description: "",
  selector: { kind: "number", options: {} },
  field: "number",
  role: "optional",
  section: null,
} as unknown as Ingredient;

function setup({ isFilling = false, hasPlace = true } = {}) {
  const jump = vi.fn<(key: string) => void>();
  const wrapper = mount(RecipeTile, {
    props: { ingredient, isMarked: false, tone: null, isFilling },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      provide: { [TILE_PLACES as symbol]: { has: () => hasPlace, jump } },
    },
  });
  return { wrapper, jump };
}

describe("RecipeTile: Zur Stelle (Fund 25)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows the button only for an ingredient with a place, named for screen readers", () => {
    const { wrapper } = setup();
    const button = wrapper.find("[data-tile-jump]");
    expect(button.attributes("aria-label")).toBe("Zur Stelle");
    expect(button.attributes("title")).toBe("Zur Stelle");
    expect(setup({ hasPlace: false }).wrapper.find("[data-tile-jump]").exists()).toBe(false);
  });

  it("jumps on every click of the button without marking the tile by itself", async () => {
    const { wrapper, jump } = setup({ isFilling: true });
    await wrapper.find("[data-tile-jump]").trigger("click");
    await wrapper.find("[data-tile-jump]").trigger("click");
    expect(jump).toHaveBeenCalledTimes(2);
    expect(jump).toHaveBeenCalledWith("temp");
    expect(wrapper.emitted("pick")).toBeUndefined();
  });

  it("a click on the tile only picks it and never jumps; the keyboard works as on a button", async () => {
    const { wrapper, jump } = setup();
    await wrapper.find("[data-tile]").trigger("click");
    await wrapper.find("[data-tile]").trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("pick")).toHaveLength(2);
    expect(jump).not.toHaveBeenCalled();
  });

  it("shows no button without a page that knows places", () => {
    const wrapper = mount(RecipeTile, {
      props: { ingredient, isMarked: false, tone: null },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    expect(wrapper.find("[data-tile-jump]").exists()).toBe(false);
  });
});
