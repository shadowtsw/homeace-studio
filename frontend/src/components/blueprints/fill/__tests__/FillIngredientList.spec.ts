// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";

import BlueprintFillList from "../BlueprintFillList.vue";

const base = { description: "", section: null };
const lamp = {
  ...base,
  key: "lamp",
  name: "Lampe",
  selector: { kind: "entity", options: { filter: [{ domain: "light" }] } },
  field: "thing",
  role: "required",
  default: null,
} as unknown as Ingredient;
const sensor = {
  ...base,
  key: "sensor",
  name: "Sensor",
  selector: { kind: "entity", options: { filter: [{ domain: "sensor" }] } },
  field: "thing",
  role: "optional",
  default: [],
} as unknown as Ingredient;
const delay = {
  ...base,
  key: "delay",
  name: "Wartezeit",
  selector: { kind: "number", options: {} },
  field: "number",
  role: "optional",
  default: 5,
} as unknown as Ingredient;
const recipe = {
  domain: "automation",
  ingredients: [lamp, sensor, delay],
  sections: [],
} as unknown as Recipe;

function setup({ marked = null as string | null, values = {} as Record<string, unknown> } = {}) {
  const fillStore = useBlueprintFillStore();
  fillStore.fill = {
    target: { domain: "automation", path: "demo/light.yaml" },
    recipe,
    blueprintName: "Licht",
    name: "Licht",
    icon: "",
    categoryPath: "",
    areaId: null,
    labelIds: [],
    isOn: true,
    values,
    suggested: [],
    marked,
  } as BlueprintFill;
  const wrapper = mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, fillStore };
}

const rowOf = (wrapper: ReturnType<typeof setup>["wrapper"], key: string) =>
  wrapper.get(`[data-fill-ingredient="${key}"]`);

describe("the list while filling in with nothing marked (0.17-Fund 41)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows the blueprint's ingredients under 'Zutaten', in the groups of the card", () => {
    const { wrapper } = setup();
    expect(wrapper.get("h2").text()).toBe("Zutaten");
    const groups = wrapper.findAll("[data-fill-ingredient-group]").map((group) => group.text());
    expect(groups).toEqual(["Das brauchst du", "Kannst du anschließen", "Einstellungen"]);
    const rows = wrapper.findAll("[data-fill-ingredient]").map((row) => row.text());
    expect(rows).toEqual([
      "Lampefehlt noch",
      "Sensorkannst du so lassen",
      "Wartezeitkannst du so lassen",
    ]);
  });

  it("says a set value, and a value that does not fit", () => {
    // The home is empty here: the lamp is no thing of it
    const { wrapper } = setup({ values: { lamp: "light.kitchen", delay: 10 } });
    expect(rowOf(wrapper, "lamp").attributes("data-fill-ingredient-state")).toBe("wrong");
    expect(rowOf(wrapper, "lamp").text()).toContain("gibt es in Home Assistant nicht");
    expect(rowOf(wrapper, "delay").attributes("data-fill-ingredient-state")).toBe("filled");
    expect(rowOf(wrapper, "delay").text()).toContain("10");
    expect(rowOf(wrapper, "sensor").attributes("data-fill-ingredient-state")).toBe("default");
  });

  it("marks the ingredient on a click, like a click on its tile", async () => {
    const { wrapper, fillStore } = setup();
    await rowOf(wrapper, "delay").trigger("click");
    expect(fillStore.fill?.marked).toBe("delay");
    // The list then shows what fits, as before
    expect(wrapper.find("[data-fill-ingredients]").exists()).toBe(false);
    expect(wrapper.get("h2").text()).not.toBe("Zutaten");
  });

  it("is not there while an ingredient is marked", () => {
    const { wrapper } = setup({ marked: "lamp" });
    expect(wrapper.find("[data-fill-ingredients]").exists()).toBe(false);
  });
});
