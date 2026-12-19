// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import FillValue from "../FillValue.vue";

const ingredient = (field: string, unit?: string): Ingredient =>
  ({
    key: "wait",
    name: "Warten",
    description: "",
    selector: { kind: field, options: unit ? { unit_of_measurement: unit } : {} },
    field,
    role: "optional",
    section: null,
    default: null,
  }) as unknown as Ingredient;

function mountValue(field: string, unit?: string) {
  return mount(FillValue, {
    props: { ingredient: ingredient(field, unit), value: 5, names: {} },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("the unit behind a field in a tile (0.17.1, finding 45)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("carries its whole text as a hint, because a very long one ends with an ellipsis", () => {
    const wrapper = mountValue("number", "Mikrogramm pro Kubikmeter");
    const unit = wrapper.get(".fill-value__unit");
    expect(unit.text()).toBe("Mikrogramm pro Kubikmeter");
    expect(unit.attributes("title")).toBe("Mikrogramm pro Kubikmeter");
  });

  it("does the same for the duration's h:mm:ss", () => {
    const unit = mountValue("duration").get(".fill-value__unit");
    expect(unit.attributes("title")).toBe(unit.text());
  });
});
