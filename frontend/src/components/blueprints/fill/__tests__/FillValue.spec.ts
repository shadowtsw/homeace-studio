// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";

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
});

describe("the tile of a target (0.17.1, review finding 1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const lookups = useLookupsStore();
    lookups.areas = [{ areaId: "kitchen", name: "Küche", icon: null }];
    lookups.floors = [{ floorId: "ground", name: "Erdgeschoss", icon: null }];
    lookups.labels = [{ labelId: "kitchen", name: "Deko", icon: null, color: null }];
  });

  const target = { ...ingredient("target"), field: "thing", role: "required" } as Ingredient;
  const textOf = (value: unknown) =>
    mount(FillValue, {
      props: { ingredient: target, value, names: {} },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    })
      .get(".fill-value__text")
      .text();

  it("names an area, a floor and a label, also one with the ID of the area", () => {
    expect(textOf({ area_id: "kitchen" })).toBe("Küche");
    expect(textOf({ floor_id: ["ground"], label_id: ["kitchen"] })).toBe("Erdgeschoss, Deko");
  });

  it("says what is left out, and asks for a value only when the target names nothing", () => {
    expect(textOf({ floor_id: "ground", exclude: { area_id: "kitchen" } })).toBe(
      "Erdgeschoss, ohne Küche",
    );
    expect(textOf({ label_id: "gone" })).toBe("gone");
    expect(textOf({ entity_id: [] })).toBe(de.blueprints.fill.missing);
  });
});
