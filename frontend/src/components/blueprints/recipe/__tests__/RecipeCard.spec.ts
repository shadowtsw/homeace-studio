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
const buttons = (wrapper: ReturnType<typeof setup>) =>
  wrapper.findAll("[data-recipe-view] [role=radio]");
const on = (wrapper: ReturnType<typeof setup>) =>
  buttons(wrapper)
    .find((button) => button.attributes("aria-checked") === "true")
    ?.text();

describe("RecipeCard: Alle | Geändert", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("has two named buttons with the counts of what the filter is about", () => {
    const wrapper = setup((key) => key === "s3" || key === "s7");
    expect(buttons(wrapper).map((button) => button.text())).toEqual(["Alle14", "Geändert2"]);
    expect(buttons(wrapper)[1]?.attributes("title")).toContain("dieser Eintrag selbst festlegt");
  });

  it("starts on Geändert when something is changed", () => {
    const wrapper = setup((key) => key === "s3" || key === "s7");
    expect(on(wrapper)).toBe("Geändert2");
    expect(tiles(wrapper)).toEqual(["s3", "s7"]);
  });

  it("starts on Alle when nothing is changed, so the card is not empty", () => {
    const wrapper = setup(() => false);
    expect(on(wrapper)).toBe("Alle14");
    expect(tiles(wrapper)).toHaveLength(14);
    expect(wrapper.find("[data-recipe-nothing-changed]").exists()).toBe(false);
  });

  it("shows all when Alle is chosen", async () => {
    const wrapper = setup((key) => key === "s3");
    await buttons(wrapper)[0]?.trigger("click");
    expect(tiles(wrapper)).toHaveLength(14);
  });

  it("keeps a tile that was marked, even when it is no longer changed", async () => {
    let mine = new Set(["s3"]);
    const wrapper = setup((key) => mine.has(key));
    await wrapper.setProps({ marked: "s3" });
    mine = new Set();
    await wrapper.setProps({ isMine: (key: string) => mine.has(key), marked: null });
    expect(tiles(wrapper)).toEqual(["s3"]);
  });

  it("keeps the head of a group with nothing changed and says so, with a way out", async () => {
    const wrapper = setup((key) => key === "s3");
    // "Kannst du anschließen" has nothing changed: its head stays, its tile does not
    expect(wrapper.text()).toContain("Kannst du anschließen");
    expect(tiles(wrapper)).toEqual(["s3"]);
    expect(wrapper.findAll("[data-recipe-nothing-changed]")).toHaveLength(1);
    expect(wrapper.find("[data-recipe-nothing-changed]").text()).toContain(
      "Nichts geändert, hier gilt die Vorgabe.",
    );

    await wrapper.find("[data-recipe-show-all]").trigger("click");
    expect(on(wrapper)).toBe("Alle14");
    expect(tiles(wrapper)).toHaveLength(14);
  });

  it("keeps both groups and says it twice when the entry's own list is empty", async () => {
    let mine = new Set(["s3"]);
    const wrapper = setup((key) => mine.has(key));
    mine = new Set();
    await wrapper.setProps({ isMine: (key: string) => mine.has(key) });
    await buttons(wrapper)[1]?.trigger("click");
    expect(tiles(wrapper)).toEqual([]);
    expect(wrapper.text()).toContain("Kannst du anschließen");
    expect(wrapper.text()).toContain("Einstellungen");
    expect(wrapper.findAll("[data-recipe-nothing-changed]")).toHaveLength(2);
  });

  it("has no switch while filling in", () => {
    const wrapper = setup();
    expect(wrapper.find("[data-recipe-view]").exists()).toBe(false);
    expect(tiles(wrapper)).toHaveLength(14);
  });
});
