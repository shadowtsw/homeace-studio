// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import RecipeTile, { type TileNote } from "../RecipeTile.vue";

const ingredient = {
  key: "motion",
  name: "Bewegungsmelder",
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: "optional",
  section: null,
} as unknown as Ingredient;

function setup(note: TileNote | null, isMarked = false) {
  return mount(RecipeTile, {
    props: { ingredient, isMarked, tone: note ? "wrong" : null, isFilling: true, note },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("RecipeTile: a value that does not fit warns", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("has the warning class, the triangle and the warning line", () => {
    const wrapper = setup({ text: "passt nicht", isWarning: true, icon: "mdi-alert-outline" });
    expect(wrapper.find(".recipe-tile").classes()).toContain("recipe-tile--misfit");
    expect(wrapper.find(".recipe-tile__desc .mdi-alert-outline").exists()).toBe(true);
    expect(wrapper.find(".recipe-tile__desc--warn").exists()).toBe(true);
  });

  it("keeps sign and line when marked", () => {
    const wrapper = setup(
      { text: "passt nicht", isWarning: true, icon: "mdi-alert-outline" },
      true,
    );
    expect(wrapper.find(".recipe-tile").classes()).toContain("recipe-tile--marked");
    expect(wrapper.find(".mdi-alert-outline").exists()).toBe(true);
  });

  it("has neither without the problem", () => {
    const wrapper = setup({ text: "gibt es nicht", isWarning: true });
    expect(wrapper.find(".recipe-tile").classes()).not.toContain("recipe-tile--misfit");
    expect(wrapper.find(".mdi-alert-outline").exists()).toBe(false);
    expect(setup(null).find(".recipe-tile").classes()).not.toContain("recipe-tile--misfit");
  });
});
