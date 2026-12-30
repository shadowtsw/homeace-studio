// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { areaFilter } from "@/utils/entries/entryFilter";

import BlueprintFillList from "../BlueprintFillList.vue";

const tile = (key: string): Ingredient =>
  ({
    key,
    name: key,
    description: "",
    selector: {
      kind: "entity",
      options: { filter: [{ domain: "binary_sensor", device_class: "motion" }] },
    },
    field: "thing",
    role: "required",
    section: null,
    default: null,
  }) as unknown as Ingredient;

const sensors = (count: number, deviceClass: string) =>
  Array.from({ length: count }, (_, index) => ({
    entityId: `binary_sensor.${deviceClass}_${index}`,
    name: `${deviceClass} ${index}`,
    shortName: `${deviceClass} ${index}`,
    domain: "binary_sensor",
    state: "on",
    unit: null,
    deviceClass,
    options: null,
    labels: [],
    areaId: null,
    categoryPath: null,
  })) as unknown as ReturnType<typeof useLookupsStore>["entities"];

function setup(entities: ReturnType<typeof sensors>, category?: string) {
  const fillStore = useBlueprintFillStore();
  fillStore.fill = {
    target: { domain: "automation", path: "demo/motion.yaml" },
    recipe: {
      domain: "automation",
      ingredients: [tile("first"), tile("second")],
      sections: [],
    } as unknown as Recipe,
    blueprintName: "Melder",
    name: "Melder",
    icon: "",
    categoryPath: null,
    areaId: null,
    labelIds: [],
    isOn: true,
    values: {},
    suggested: [],
    marked: "first",
  } as unknown as BlueprintFill;
  useLookupsStore().entities = entities;
  useLookupsStore().areas = [{ areaId: "attic", name: "Dachboden" }] as ReturnType<
    typeof useLookupsStore
  >["areas"];
  // Narrowed to a room, so what has none stands below
  useStudioStore().category = category ?? areaFilter("attic");
  const wrapper = mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, fillStore };
}

describe("long lists below the fitting rows (Fund 122)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says how many more things without a room there are", () => {
    const { wrapper } = setup(sensors(153, "motion"));

    expect(wrapper.get("[data-fill-more]").text()).toBe("… und 3 weitere. Die Suche grenzt ein.");
  });

  it("says how many more things that do not fit there are", async () => {
    const { wrapper } = setup(sensors(152, "door"), CATEGORY_FILTER.all);
    await wrapper.get("[data-fill-show-others]").trigger("click");

    expect(wrapper.get("[data-fill-more]").text()).toBe("… und 2 weitere. Die Suche grenzt ein.");
  });
});

describe("folds of the list below the fitting rows", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('keeps "Gehört zu keinem Raum" folded while its rows are gone for a moment (Fund 121)', async () => {
    const { wrapper } = setup(sensors(2, "motion"));
    const lookups = useLookupsStore();
    await wrapper.get("[data-fill-loose]").trigger("click");
    expect(wrapper.find("[data-fill-candidate]").exists()).toBe(false);

    lookups.entities = sensors(0, "motion");
    await nextTick();
    lookups.entities = sensors(2, "motion");
    await nextTick();

    expect(wrapper.find("[data-fill-loose]").exists()).toBe(true);
    expect(wrapper.find("[data-fill-candidate]").exists()).toBe(false);
  });

  it('starts "Passt eigentlich nicht" folded for another ingredient', async () => {
    const { wrapper, fillStore } = setup(sensors(2, "door"), CATEGORY_FILTER.all);
    await wrapper.get("[data-fill-show-others]").trigger("click");
    expect(wrapper.find("[data-fill-show-others]").exists()).toBe(false);

    fillStore.fill!.marked = "second";
    await nextTick();

    expect(wrapper.find("[data-fill-show-others]").exists()).toBe(true);
  });
});
