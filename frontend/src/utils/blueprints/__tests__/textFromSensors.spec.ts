// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import FillValue from "@/components/blueprints/fill/FillValue.vue";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { EntityOption } from "@/types/editor";

import { helperCandidatesFor } from "../fillCandidates";
import { helperIdOf, helperUseOf, helperValue } from "../helperValues";
import { tileDropFor } from "../tileDrop";

const WIDE = [
  "input_text",
  "text",
  "input_select",
  "select",
  "input_number",
  "number",
  "counter",
  "input_datetime",
  "sensor",
];

const text = {
  key: "value",
  name: "Wert",
  description: "",
  selector: { kind: "text", options: {} },
  field: "text",
  role: "optional",
  section: null,
  default: null,
} as unknown as Ingredient;

const recipeWith = (flow: unknown): Recipe => ({ ingredients: [text], flow }) as unknown as Recipe;
const ref = { "!input": "value" };
const sent = recipeWith({ actions: [{ action: "number.set_value", data: { value: ref } }] });
/** A state condition takes a text helper's ID, and no formula. */
const compared = recipeWith({
  conditions: [{ condition: "state", entity_id: "sensor.a", state: ref }],
});

const entity = (entityId: string) =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    state: "21",
    unit: null,
    areaId: null,
    categoryPath: null,
  }) as EntityOption;

describe("a text takes sensors and other helpers where a formula goes in (0.18, Fund 202)", () => {
  it("offers every kind whose state is a text", () => {
    expect(helperUseOf({ recipe: sent, ingredient: text })).toEqual({
      domains: WIDE,
      as: "formula",
    });
  });

  it("stays with text helpers where an entity ID goes in", () => {
    expect(helperUseOf({ recipe: compared, ingredient: text })).toEqual({
      domains: ["input_text"],
      as: "entity",
    });
    expect(helperValue({ field: "text", entityId: "sensor.t", as: "entity" })).toBeNull();
    // A typed text that looks like a sensor stays a text
    expect(helperIdOf({ field: "text", value: "sensor.t" })).toBeNull();
  });

  it("reads it with the formula as for a text helper, by click and by drop", () => {
    const written = "{{ states('sensor.t') }}";

    expect(helperValue({ field: "text", entityId: "sensor.t", as: "formula" })).toBe(written);
    expect(helperIdOf({ field: "text", value: written })).toBe("sensor.t");
    expect(
      tileDropFor({
        ingredient: text,
        recipe: sent,
        value: undefined,
        home: { entities: [], devices: [], areaIds: [] },
        dragged: { kind: "entity", id: "sensor.t" },
      }),
    ).toEqual({ kind: "insert", value: written });
  });

  it("lists text helpers first, then other helpers, then the rest", () => {
    const found = helperCandidatesFor({
      domains: WIDE,
      entities: ["sensor.t", "input_number.n", "light.a", "input_text.x"].map(entity),
      scope: { kind: "all" },
      search: "",
    });

    expect(found.here.map((row) => row.id)).toEqual(["input_text.x", "input_number.n", "sensor.t"]);
  });

  it("shows a formula written by hand as the sensor and changes nothing", () => {
    setActivePinia(createPinia());
    const wrapper = mount(FillValue, {
      props: {
        ingredient: text,
        value: "{{ states('sensor.t') }}",
        names: { "sensor.t": "Außen" },
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    expect(wrapper.get("[data-fill-helper]").text()).toBe("Außen");
    expect(wrapper.emitted("update")).toBeUndefined();
  });
});
