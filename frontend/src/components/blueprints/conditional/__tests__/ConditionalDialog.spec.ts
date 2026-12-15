// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { readSimpleConditional, SIMPLE_KIND } from "@/core/blueprints/form/conditional";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useConditionalStore } from "@/stores/conditionalStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import ConditionalDialog from "../ConditionalDialog.vue";

const target = {
  key: "target",
  name: "Solltemperatur",
  description: "",
  selector: { kind: "number", options: { unit_of_measurement: "°C" } },
  field: "number",
  role: "optional",
  section: null,
  default: 21,
} as unknown as Ingredient;

const recipe = {
  ingredients: [target],
  sections: [],
  flow: {
    actions: [{ action: "climate.set_temperature", data: { temperature: { "!input": "target" } } }],
  },
} as unknown as Recipe;

const entity = (entityId: string, state: string) =>
  ({ entityId, name: entityId, state, domain: entityId.split(".")[0], unit: null }) as EntityOption;

function setup() {
  const fill = useBlueprintFillStore();
  fill.fill = {
    target: { domain: "automation", path: "homeace/heat.yaml" },
    recipe,
    blueprintName: "Heizung",
    name: "Heizung",
    icon: "",
    categoryPath: "",
    areaId: null,
    labelIds: [],
    isOn: true,
    values: { target: 20 },
    suggested: [],
    marked: "target",
  } as never;
  useLookupsStore().entities = [entity("zone.home", "0"), entity("sun.sun", "above_horizon")];
  useConditionalStore().open("target");
  return mount(ConditionalDialog, {
    props: { isTechnicalDetailsVisible: false },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("ConditionalDialog (Je nachdem)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("starts with the value as Sonst and one row for the exception", () => {
    const wrapper = setup();
    expect(wrapper.text()).toContain("Je nachdem · Solltemperatur");
    expect(wrapper.findAll("[data-conditional-row]")).toHaveLength(1);
    const otherwise = wrapper.find("[data-conditional-otherwise] input");
    expect((otherwise.element as HTMLInputElement).value).toBe("20");
  });

  it("asks for what is empty and writes one formula on Übernehmen", async () => {
    const wrapper = setup();
    await wrapper.find("form").trigger("submit");
    expect(wrapper.text()).toContain("Noch offen: Wert in Zeile 1");
    expect(useBlueprintFillStore().fill?.values.target).toBe(20);

    await wrapper.find("[data-conditional-row] [data-conditional-value]").setValue("17");
    await wrapper.find("form").trigger("submit");

    const value = useBlueprintFillStore().fill?.values.target;
    expect(readSimpleConditional(value)).toEqual({
      rows: [{ conditions: [{ kind: SIMPLE_KIND.presence, isSomeone: false }], value: 17 }],
      otherwise: 20,
    });
    expect(useConditionalStore().openKey).toBeNull();
  });

  it("tries the rows out: the winning row lights up, nothing is saved", async () => {
    const wrapper = setup();
    await wrapper.find("[data-conditional-row] [data-conditional-value]").setValue("17");
    await wrapper.find("[data-conditional-try-switch]").trigger("click");

    // Nobody home in the lookups: row 1 wins
    expect(wrapper.find("[data-conditional-result]").text()).toContain("17 °C");
    expect(wrapper.find("[data-conditional-row]").classes()).toContain("conditional-row--win");

    await wrapper.find('[data-conditional-demo="presence"]').trigger("click");
    expect(wrapper.find("[data-conditional-result]").text()).toContain("20 °C");
    expect(wrapper.find("[data-conditional-result]").text()).toContain("(Sonst)");
    expect(wrapper.find("[data-conditional-otherwise]").classes()).toContain(
      "conditional__otherwise--win",
    );
    expect(useBlueprintFillStore().fill?.values.target).toBe(20);
  });

  it("moves, copies and deletes rows through the row menu", async () => {
    const wrapper = setup();
    await wrapper.find("[data-conditional-add-row]").trigger("click");
    const values = () =>
      wrapper
        .findAll("[data-conditional-row] [data-conditional-value]")
        .map((input) => (input.element as HTMLInputElement).value);
    await wrapper.findAll("[data-conditional-row] [data-conditional-value]")[0]!.setValue("17");

    const pick = async (row: number, label: string) => {
      await wrapper.findAll("[data-conditional-menu]")[row]!.trigger("click");
      await flushPromises();
      const option = [...document.body.querySelectorAll(".choice-list__item")].find((item) =>
        item.textContent?.includes(label),
      ) as HTMLElement;
      option.click();
      await flushPromises();
    };

    await pick(0, "Nach unten");
    expect(values()).toEqual(["", "17"]);
    await pick(1, "Duplizieren");
    expect(values()).toEqual(["", "17", "17"]);
    await pick(0, "Löschen");
    expect(values()).toEqual(["17", "17"]);
  });

  it("closes without a change on Abbrechen", async () => {
    const wrapper = setup();
    await wrapper.find("[data-conditional-row] [data-conditional-value]").setValue("17");
    await wrapper.find("[data-conditional-cancel]").trigger("click");
    expect(useConditionalStore().openKey).toBeNull();
    expect(useBlueprintFillStore().fill?.values.target).toBe(20);
  });
});
