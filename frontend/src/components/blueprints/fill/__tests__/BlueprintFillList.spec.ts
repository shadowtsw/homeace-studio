// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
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

describe("the list of a place for own steps (0.17.0, Fund 21)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const place = {
    key: "also_do",
    name: "Eigene Schritte",
    description: "",
    selector: { kind: "action", options: {} },
    field: "slot",
    role: "optional",
    section: null,
    default: [],
  } as unknown as Ingredient;
  const entity = (entityId: string, name: string, areaId: string | null) => ({
    entityId,
    name,
    shortName: name,
    domain: entityId.split(".")[0],
    state: "off",
    unit: null,
    deviceClass: null,
    options: null,
    areaId,
    categoryPath: null,
  });

  function setupPlace(ownId?: string) {
    const fillStore = useBlueprintFillStore();
    fillStore.fill = ownId
      ? null
      : ({
          target: { domain: "automation", path: "demo/light.yaml" },
          recipe: { domain: "automation", ingredients: [place], sections: [] } as unknown as Recipe,
          blueprintName: "Licht",
          name: "Licht",
          icon: "",
          categoryPath: "",
          areaId: null,
          labelIds: [],
          isOn: true,
          values: {},
          suggested: [],
          marked: "also_do",
        } as BlueprintFill);
    // A finished entry (A4): the same list, and the entry itself among the rows
    if (ownId) {
      fillStore.setEntrySession({
        recipe: { domain: "automation", ingredients: [place], sections: [] } as unknown as Recipe,
        values: {},
        marked: "also_do",
        setValue: () => undefined,
        mark: () => undefined,
        isEntry: true,
        entityId: ownId,
      });
    }
    const lookups = useLookupsStore();
    lookups.entities = [
      entity("sensor.temp", "Temperatur", "attic"),
      entity("light.attic", "Dachlicht", "attic"),
      entity("script.night", "Nachtmodus", "attic"),
      entity("scene.cosy", "Gemütlich", "attic"),
      entity("automation.garden", "Garten", "attic"),
    ] as unknown as typeof lookups.entities;
    useStudioStore().category = CATEGORY_FILTER.all;
    const wrapper = mount(BlueprintFillList, {
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    return { wrapper, fillStore };
  }

  it("lists what can become a step, scripts and scenes first, and says what a click does", () => {
    const { wrapper } = setupPlace();
    const ids = wrapper
      .findAll("[data-fill-candidate]")
      .map((row) => row.attributes("data-fill-candidate"));
    expect(ids).toEqual(["script.night", "scene.cosy", "light.attic", "automation.garden"]);
    expect(wrapper.get("[data-fill-slot]").text()).toBe(
      "Ein Klick hängt es ans Ende von „Eigene Schritte“ unten im Ablauf, oder zieh die Zeile in den Platz.",
    );
  });

  it("hands a click to the place, which puts it at the end, and ticks nothing", async () => {
    const { wrapper, fillStore } = setupPlace();
    const asked: string[] = [];
    fillStore.registerSlotEnd("also_do", (entityId) => asked.push(entityId));
    await wrapper.get('[data-fill-candidate="script.night"]').trigger("click");
    expect(asked).toEqual(["script.night"]);
    expect(wrapper.emitted("openDetail")).toHaveLength(1);
    expect(fillStore.fill?.values).toEqual({});
    expect(wrapper.get('[data-fill-candidate="script.night"]').attributes("aria-pressed")).toBe(
      "false",
    );
  });

  it("marks the entry itself pale, with a label, and a click says why instead of putting it in (A4)", async () => {
    const { wrapper, fillStore } = setupPlace("automation.garden");
    const asked: string[] = [];
    fillStore.registerSlotEnd("also_do", (entityId) => asked.push(entityId));
    const row = wrapper.get('[data-fill-candidate="automation.garden"]');

    expect(row.get("[data-fill-self]").text()).toBe("diese Automation");
    expect(row.attributes("aria-disabled")).toBe("true");
    expect(wrapper.find('[data-fill-candidate="script.night"] [data-fill-self]').exists()).toBe(
      false,
    );

    await row.trigger("click");
    expect(asked).toEqual([]);
    expect(row.get("[data-blocked-reason]").text()).toBe(
      "Eine Automation kann sich nicht selbst starten.",
    );
  });

  it("names a script as such", () => {
    const { wrapper } = setupPlace("script.night");

    expect(wrapper.get('[data-fill-candidate="script.night"] [data-fill-self]').text()).toBe(
      "dieses Skript",
    );
  });
});
