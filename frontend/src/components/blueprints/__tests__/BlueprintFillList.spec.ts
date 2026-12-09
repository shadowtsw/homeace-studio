// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { areaFilter } from "@/utils/entries/entryFilter";

import BlueprintFillList from "../BlueprintFillList.vue";

const lamp = {
  key: "lamp",
  name: "Lampe",
  description: "",
  selector: { kind: "entity", options: { filter: [{ domain: "light" }] } },
  field: "thing",
  role: "required",
  section: null,
  default: null,
} as unknown as Ingredient;

const recipe = { domain: "automation", ingredients: [lamp], sections: [] } as unknown as Recipe;

function setup(category: string) {
  const fillStore = useBlueprintFillStore();
  fillStore.fill = {
    target: { domain: "automation", path: "demo/light.yaml" },
    recipe,
    blueprintName: "Licht",
    name: "Licht",
    icon: "",
    categoryPath: "Haus/Licht",
    areaId: null,
    labelIds: [],
    isOn: true,
    values: {},
    suggested: [],
    marked: "lamp",
  } as BlueprintFill;
  const lookups = useLookupsStore();
  lookups.areas = [{ areaId: "attic", name: "Dachboden" }] as typeof lookups.areas;
  const studio = useStudioStore();
  studio.category = category;
  const wrapper = mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, studio };
}

/** The line as read: whitespace folded (the button keeps its gap by padding, as in EntryListHead). */
const lineOf = (wrapper: ReturnType<typeof setup>["wrapper"]): string =>
  wrapper.get("[data-fill-filter-line]").text().replace(/\s+/g, " ").replace(/ ?· ?/, " · ");

describe("the filter line under the search while filling in (0.17-Fund 7)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says it is not filtered under Alle, and how to narrow", () => {
    const { wrapper } = setup(CATEGORY_FILTER.all);
    expect(lineOf(wrapper)).toBe("Nicht gefiltert · Bereich links wählen grenzt ein.");
    expect(wrapper.find("[data-fill-filter-everywhere]").exists()).toBe(false);
  });

  it("names the area and offers Überall zeigen", async () => {
    const { wrapper, studio } = setup(areaFilter("attic"));
    expect(lineOf(wrapper)).toBe("Gefiltert: Bereich „Dachboden“ · Überall zeigen");
    await wrapper.get("[data-fill-filter-everywhere]").trigger("click");
    expect(studio.category).toBe(CATEGORY_FILTER.all);
    expect(lineOf(wrapper)).toContain("Nicht gefiltert");
  });

  it("names the folder by its last part", () => {
    const { wrapper } = setup("Haus/Licht");
    expect(lineOf(wrapper)).toBe("Gefiltert: Ordner „Licht“ · Überall zeigen");
  });

  it("stays when the search finds nothing", async () => {
    const { wrapper } = setup(areaFilter("attic"));
    await wrapper.get("input[type=search]").setValue("zzz");
    expect(wrapper.find("[data-fill-filter-line]").exists()).toBe(true);
  });
});
