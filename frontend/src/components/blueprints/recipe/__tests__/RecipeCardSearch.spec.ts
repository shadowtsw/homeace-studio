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

const plug = Array.from({ length: 8 }, (_, index) => `p${index}`);
const first = ["a1", "a2"];
const second = ["b1", "b2"];
const recipeOf = (keys: string[]) =>
  ({
    ingredients: keys.map((key) => ingredient(key, key.startsWith("p") ? "thing" : "number")),
    sections: [],
  }) as unknown as Recipe;
const recipe = recipeOf([...plug, ...first, ...second]);
/** A large blueprint: eight things to plug in (so the group folds by itself), two sections. */
const form = {
  fields: [],
  need: [],
  plug,
  settings: [
    { key: "first", fields: first },
    { key: "second", fields: second },
  ],
  isPlugOpen: false,
  isLarge: true,
  canCreate: true,
  missing: [],
  wrong: [],
} as unknown as FormModel;

function setup(isMine: (key: string) => boolean) {
  return mount(RecipeCard, {
    props: { recipe, form, marked: null, isFilling: true, isMine },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

type Wrapper = ReturnType<typeof setup>;
const tiles = (wrapper: Wrapper) =>
  wrapper.findAll("[data-tile]").map((tile) => tile.attributes("data-tile"));
const buttons = (wrapper: Wrapper) => wrapper.findAll("[data-recipe-view] [role=radio]");
const on = (wrapper: Wrapper) =>
  buttons(wrapper)
    .find((button) => button.attributes("aria-checked") === "true")
    ?.text();
const search = (wrapper: Wrapper, words: string) =>
  wrapper.get("input[type=search]").setValue(words);

describe("RecipeCard: the search while Geändert is on (review Fund 2)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("jumps the switch to Alle at the first letter, so the card shows what the button says", async () => {
    const wrapper = setup((key) => key === "a1");
    expect(on(wrapper)).toBe("Geändert1");
    expect(tiles(wrapper)).toEqual(["a1"]);

    await search(wrapper, "b");
    expect(on(wrapper)).toBe("Alle12");
    // The search looks through everything: both b-settings, nothing the search does not match
    expect(tiles(wrapper).filter((key) => key?.startsWith("b"))).toEqual(["b1", "b2"]);
    expect(wrapper.find("[data-recipe-nothing-changed]").exists()).toBe(false);
  });

  it("shows all of 'Kannst du anschließen' too, not a narrowed rest", async () => {
    const wrapper = setup((key) => key === "a1");
    expect(tiles(wrapper)).toEqual(["a1"]);
    await search(wrapper, "a");
    expect(tiles(wrapper).filter((key) => key?.startsWith("p"))).toEqual(plug);
  });

  it("keeps the group open that Geändert held open: it does not fold while typing", async () => {
    const wrapper = setup((key) => key === "p3");
    expect(tiles(wrapper)).toEqual(["p3"]);
    await search(wrapper, "x");
    expect(
      wrapper.get("[data-recipe-zone=optional] [aria-expanded]").attributes("aria-expanded"),
    ).toBe("true");
    expect(tiles(wrapper).filter((key) => key?.startsWith("p"))).toHaveLength(8);
  });

  it("stays on Alle when the search is cleared", async () => {
    const wrapper = setup((key) => key === "a1");
    await search(wrapper, "b");
    await search(wrapper, "");
    expect(on(wrapper)).toBe("Alle12");
    // The sections fold again as on any "Alle"; the group Geändert held open stays open
    expect(tiles(wrapper)).toEqual(plug);
  });

  it("does not touch the switch while only Alle is on and the search starts", async () => {
    const wrapper = setup(() => false);
    expect(on(wrapper)).toBe("Alle12");
    await search(wrapper, "a");
    expect(on(wrapper)).toBe("Alle12");
  });
});

describe("RecipeCard: Geändert and a marked tile while a search stands (counter-review G1, G2)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("clears the search when Geändert is chosen, so only changed tiles stand there (G1)", async () => {
    const wrapper = setup((key) => key === "a1");
    await search(wrapper, "a");
    expect(on(wrapper)).toBe("Alle12");
    expect(tiles(wrapper).filter((key) => key?.startsWith("a"))).toEqual(["a1", "a2"]);

    await buttons(wrapper)[1]?.trigger("click");
    expect(on(wrapper)).toBe("Geändert1");
    expect((wrapper.get("input[type=search]").element as HTMLInputElement).value).toBe("");
    expect(tiles(wrapper)).toEqual(["a1"]);
  });

  it("keeps the tile marked by a click in the list while a search hides it (G2)", async () => {
    const wrapper = setup(() => false);
    await search(wrapper, "a");
    expect(tiles(wrapper)).not.toContain("b1");

    await wrapper.setProps({ marked: "b1" });
    expect(tiles(wrapper)).toContain("b1");
    expect(tiles(wrapper)).not.toContain("b2");
  });

  it("has the section of that tile open after the search is cleared (G2)", async () => {
    const wrapper = setup(() => false);
    await search(wrapper, "a");
    await wrapper.setProps({ marked: "b1" });
    await search(wrapper, "");
    expect(tiles(wrapper)).toEqual(expect.arrayContaining(["b1", "b2"]));
  });
});

describe("RecipeCard: the start rule and the order (review Fund 8)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("starts again by the rule when another blueprint is put in", async () => {
    const wrapper = setup((key) => key === "a1");
    expect(on(wrapper)).toBe("Geändert1");

    // Another entry, nothing changed in it: the card is not left on an empty "Geändert"
    await wrapper.setProps({
      recipe: recipeOf([...plug, ...first, ...second]),
      isMine: () => false,
    });
    expect(on(wrapper)).toBe("Alle12");

    await wrapper.setProps({
      recipe: recipeOf([...plug, ...first, ...second]),
      isMine: (key: string) => key === "b2",
    });
    expect(on(wrapper)).toBe("Geändert1");
    expect(tiles(wrapper)).toEqual(["b2"]);
  });

  it("keeps the settings in the order of their sections, over several sections", () => {
    const wrapper = setup((key) => ["b1", "a2", "b2", "a1"].includes(key));
    expect(tiles(wrapper)).toEqual(["a1", "a2", "b1", "b2"]);
  });
});

describe("RecipeCard: a blueprint with nothing to fill in (review Fund 7)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const emptyForm = { ...form, plug: [], settings: [], isLarge: false } as unknown as FormModel;
  const mountEmpty = (ingredients: Ingredient[]) =>
    mount(RecipeCard, {
      props: {
        recipe: { ingredients, sections: [] } as unknown as Recipe,
        form: emptyForm,
        marked: null,
        isFilling: true,
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

  it("says so when the blueprint has no inputs", () => {
    expect(mountEmpty([]).get("[data-nothing-to-fill]").text()).toBe(
      "Diese Blueprint hat nichts zum Ausfüllen.",
    );
  });

  it("says that nothing is visible for now when the inputs are only hidden", () => {
    expect(
      mountEmpty([ingredient("x")])
        .get("[data-nothing-to-fill]")
        .text(),
    ).toBe("Gerade ist nichts zum Ausfüllen sichtbar.");
  });

  it("says nothing of the kind on a card that shows tiles", () => {
    expect(
      setup(() => false)
        .find("[data-nothing-to-fill]")
        .exists(),
    ).toBe(false);
  });
});
