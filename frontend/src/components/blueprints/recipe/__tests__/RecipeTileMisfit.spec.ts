// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { TileNote, TileTone } from "@/types/recipeCard";

import RecipeTile from "../RecipeTile.vue";

const ingredient = {
  key: "motion",
  name: "Bewegungsmelder",
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: "optional",
  section: null,
} as unknown as Ingredient;

const TRIANGLE = "mdi-alert-outline";
const misfit: TileNote = { text: "passt nicht dazu", isWarning: true, icon: TRIANGLE };

function setup({
  note,
  tone = null,
  isMarked = false,
}: {
  note: TileNote | null;
  tone?: TileTone | null;
  isMarked?: boolean;
}) {
  return mount(RecipeTile, {
    props: { ingredient, isMarked, tone, isFilling: true, note },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

// Every warning line on a tile has the triangle; the warning frame comes from the tone `wrong`
// alone (counter-review 235, finding 8), so a warning that is no wrong value gets no new frame
describe("RecipeTile: a warning line shows the triangle, the tone gives the frame", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("a value that does not fit: the tone frames it, the line is orange with the triangle", () => {
    const tile = setup({ note: misfit, tone: "wrong" }).get(".recipe-tile");

    expect(tile.classes()).toContain("recipe-tile--wrong");
    expect(tile.find(".recipe-tile__desc--warn").exists()).toBe(true);
    expect(tile.find(`.recipe-tile__desc .${TRIANGLE}`).exists()).toBe(true);
  });

  it("marked: the accent frame wins, triangle and line stay", () => {
    const tile = setup({ note: misfit, tone: "wrong", isMarked: true }).get(".recipe-tile");

    expect(tile.classes()).toEqual(
      expect.arrayContaining(["recipe-tile--marked", "recipe-tile--wrong"]),
    );
    expect(tile.find(`.recipe-tile__desc--warn .${TRIANGLE}`).exists()).toBe(true);
    // jsdom applies no scoped styles: the mark's rule comes after the warning frame, same weight
    const source = Object.values(
      import.meta.glob<string>("../RecipeTile.vue", {
        query: "?raw",
        import: "default",
        eager: true,
      }),
    ).join("");
    const css = source.slice(source.indexOf("<style"));
    expect(css.indexOf(".recipe-tile--wrong {")).toBeGreaterThan(0);
    expect(css.indexOf(".recipe-tile--marked,")).toBeGreaterThan(
      css.indexOf(".recipe-tile--wrong {"),
    );
    expect(css).not.toContain("--misfit");
  });

  it("the triangle sets no frame of its own: without the tone there is none", () => {
    const tile = setup({ note: misfit }).get(".recipe-tile");

    expect(tile.find(`.${TRIANGLE}`).exists()).toBe(true);
    expect(tile.classes().filter((name) => name.startsWith("recipe-tile--"))).toEqual([
      "recipe-tile--filling",
    ]);
  });

  it("a line that is no warning stays grey, without the triangle", () => {
    const tile = setup({ note: { text: "passt zum Bereich", isWarning: false } }).get(
      ".recipe-tile",
    );

    expect(tile.find(".recipe-tile__desc").exists()).toBe(true);
    expect(tile.find(".recipe-tile__desc--warn").exists()).toBe(false);
    expect(tile.find(`.${TRIANGLE}`).exists()).toBe(false);
    expect(setup({ note: null }).find(`.${TRIANGLE}`).exists()).toBe(false);
  });
});
