// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { FormModel } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import RecipeCard from "../RecipeCard.vue";

const ingredient = (key: string, field = "number") =>
  ({
    key,
    name: key,
    description: "",
    selector: { kind: field, options: {} },
    field,
    role: "optional",
    section: null,
  }) as unknown as Ingredient;

const settings = Array.from({ length: 13 }, (_, index) => `s${index}`);
const recipe = {
  ingredients: [ingredient("p", "thing"), ...settings.map((key) => ingredient(key))],
  sections: [],
} as unknown as Recipe;
const form = {
  fields: [],
  need: [],
  plug: ["p"],
  settings: [{ key: null, fields: settings }],
  isPlugOpen: true,
  isLarge: true,
  canCreate: true,
  missing: [],
  wrong: [],
} as unknown as FormModel;

function setup(isMine?: (key: string) => boolean) {
  return mount(RecipeCard, {
    props: { recipe, form, marked: null, isFilling: true, isMine },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

const tiles = (wrapper: ReturnType<typeof setup>) =>
  wrapper.findAll("[data-tile]").map((tile) => tile.attributes("data-tile"));

describe("RecipeCard: Nur meine", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows only the entry's own values of a large blueprint at first", () => {
    const wrapper = setup((key) => key === "s3" || key === "s7");
    expect(tiles(wrapper)).toEqual(["s3", "s7"]);
    expect(wrapper.find("[data-recipe-mine]").text()).toContain("2");
  });

  it("shows all when turned off", async () => {
    const wrapper = setup((key) => key === "s3");
    await wrapper.find("[data-recipe-mine]").trigger("click");
    expect(tiles(wrapper)).toHaveLength(14);
  });

  it("keeps a tile that was marked, even when it is no longer its own", async () => {
    let mine = new Set(["s3"]);
    const wrapper = setup((key) => mine.has(key));
    await wrapper.setProps({ marked: "s3" });
    mine = new Set();
    await wrapper.setProps({ isMine: (key: string) => mine.has(key), marked: null });
    expect(tiles(wrapper)).toEqual(["s3"]);
  });

  it("says so when nothing is its own", () => {
    const wrapper = setup(() => false);
    expect(tiles(wrapper)).toEqual([]);
    expect(wrapper.text()).toContain("Hier ist nichts gesetzt");
  });

  it("has no switch while filling in", () => {
    const wrapper = setup();
    expect(wrapper.find("[data-recipe-mine]").exists()).toBe(false);
    expect(tiles(wrapper)).toHaveLength(14);
  });
});
