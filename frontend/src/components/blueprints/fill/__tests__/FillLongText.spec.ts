// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import FillValue from "../FillValue.vue";

// jsdom lays nothing out, so it watches neither sizes nor media
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const TWO_LINES = "First line\nSecond line";

const textIngredient = (options: Record<string, unknown>, extra: Partial<Ingredient> = {}) =>
  ({
    key: "message",
    name: "Nachricht",
    description: "",
    selector: { kind: "text", options },
    field: "text",
    role: "optional",
    section: null,
    ...extra,
  }) as Ingredient;

const formulaIngredient = (extra: Partial<Ingredient> = {}) =>
  textIngredient({}, { selector: { kind: "template", options: {} }, field: "formula", ...extra });

function mountTile({ ingredient, value }: { ingredient: Ingredient; value?: unknown }) {
  const wrapper = mount(FillValue, {
    props: { ingredient, value, names: {} },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true, FormulaEditor: true },
    },
  });
  return {
    wrapper,
    button: () => wrapper.get("[data-fill-long-text]"),
    area: () => wrapper.get<HTMLTextAreaElement>("textarea[data-chip-input]"),
    apply: () => wrapper.get(".chip-editor .btn--primary").trigger("click"),
    sent: () => (wrapper.emitted("update") ?? []).map(([next]) => next),
  };
}

describe("a text over several lines in a blueprint tile (0.18, Fund 179)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("opens the flow's field with several lines and keeps every line break", async () => {
    const tile = mountTile({ ingredient: textIngredient({ multiline: true }), value: TWO_LINES });
    expect(tile.wrapper.find("input").exists()).toBe(false);
    await tile.button().trigger("click");
    expect(tile.area().element.value).toBe(TWO_LINES);
    await tile.area().setValue(`${TWO_LINES}\nThird line`);
    await tile.apply();
    expect(tile.sent()).toEqual([`${TWO_LINES}\nThird line`]);
  });

  it("shows the line break of a value the blueprint asks for in one line", async () => {
    const tile = mountTile({ ingredient: textIngredient({}), value: TWO_LINES });
    await tile.button().trigger("click");
    expect(tile.area().element.value).toBe(TWO_LINES);
  });

  it("starts with the default, and only looking changes nothing", async () => {
    const ingredient = textIngredient({ multiline: true }, { default: TWO_LINES });
    const tile = mountTile({ ingredient });
    expect(tile.button().classes()).toContain("fill-value-button--default");
    await tile.button().trigger("click");
    expect(tile.area().element.value).toBe(TWO_LINES);
    await tile.apply();
    expect(tile.sent()).toEqual([]);
  });

  it("says that a needed text is missing", () => {
    const ingredient = textIngredient({ multiline: true }, { role: "required" });
    const button = mountTile({ ingredient }).button();
    expect(button.text()).toBe(de.blueprints.fill.missing);
    expect(button.classes()).toContain("fill-value-button--missing");
  });

  it("keeps the field in the tile for a text of one line", () => {
    const tile = mountTile({ ingredient: textIngredient({}), value: "Hello" });
    expect(tile.wrapper.get("input").element.value).toBe("Hello");
  });

  it("opens the formula window for a template, also over several lines", async () => {
    const value = "{% set a = 1 %}\n{{ a }}";
    const tile = mountTile({ ingredient: formulaIngredient(), value });
    await tile.button().trigger("click");
    const editor = tile.wrapper.getComponent({ name: "FormulaEditor" });
    expect(editor.props("modelValue")).toBe(value);
    editor.vm.$emit("update:modelValue", `${value}\n{{ a + 1 }}`);
    await tile.apply();
    expect(tile.sent()).toEqual([`${value}\n{{ a + 1 }}`]);
  });
});
