// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { emptyRecipe, type Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import IngredientWindow from "../IngredientWindow.vue";

const ingredient = (words: Partial<Ingredient>): Ingredient =>
  ({
    key: "door",
    name: "Tür",
    description: "",
    selector: { kind: "entity", options: {} },
    field: "entity",
    role: "required",
    section: null,
    ...words,
  }) as Ingredient;

function mountWindow(words: Partial<Ingredient>) {
  return mount(IngredientWindow, {
    props: {
      recipe: emptyRecipe(),
      ingredient: ingredient(words),
      anchor: document.body,
      placeCount: 0,
      placeIndex: -1,
      isTechnicalDetailsVisible: false,
      isAuthoring: true,
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

/** Review 16.12., finding 13 v2: the hint line says what saving drops from a typed name. */
describe("IngredientWindow: names without HTML tags", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
  });

  it("says in the hint line that a real tag goes, the name as it will be saved", () => {
    const wrapper = mountWindow({ name: "Tür <b>vorne</b>" });

    const hint = document.querySelector(".ingredient-window__hint");
    expect(hint?.textContent).toContain("Wird ohne HTML-Tags gespeichert: „Tür vorne“");
    expect(hint?.classList.contains("is-warn")).toBe(true);
    wrapper.unmount();
  });

  it("says nothing for a compared text", () => {
    const wrapper = mountWindow({ name: "Lux < 30", description: "wenn x <= 5 und y > 2" });

    expect(document.querySelector(".ingredient-window__hint")?.textContent).not.toContain(
      "HTML-Tags",
    );
    wrapper.unmount();
  });
});
