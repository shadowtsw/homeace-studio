// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { DeviceOption } from "@/services/blueprintsService";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";

import BlueprintFillList from "../BlueprintFillList.vue";

/**
 * Fund 59 (0.17.3): a target with a lamp and an area could only be emptied as a whole with "×";
 * the list offered only entities, though the tile asks for "Entitäten, Geräte oder Bereiche".
 * Areas and devices are rows of the list now: ticked when the target names them, a click takes
 * one out or puts one in, as for entities. Floors and labels stay and are named.
 */

const lights = {
  key: "lights",
  name: "Lampen",
  description: "",
  selector: { kind: "target", options: { entity: [{ domain: "light" }] } },
  field: "thing",
  role: "required",
  section: null,
  default: null,
} as unknown as Ingredient;

const entity = (entityId: string, name: string, areaId: string | null, deviceId = null) => ({
  entityId,
  name,
  shortName: name,
  domain: entityId.split(".")[0],
  state: "off",
  unit: null,
  deviceClass: null,
  options: null,
  areaId,
  deviceId,
  categoryPath: null,
});

const device = (deviceId: string, name: string, areaId: string): DeviceOption => ({
  deviceId,
  name,
  manufacturer: null,
  model: null,
  modelId: null,
  integrations: [],
  areaId,
  areaName: null,
});

function setup(value: unknown) {
  const recipe = { domain: "automation", ingredients: [lights], sections: [], flow: {} };
  const lookups = useLookupsStore();
  lookups.areas = [
    { areaId: "kitchen", name: "Küche", icon: null },
    { areaId: "attic", name: "Dachboden", icon: null },
    { areaId: "cellar", name: "Keller", icon: null },
  ];
  lookups.floors = [{ floorId: "ground", name: "Erdgeschoss", icon: null }];
  lookups.labels = [{ labelId: "night", name: "Nacht", icon: null, color: null }];
  lookups.entities = [
    entity("light.kitchen", "Küchenlicht", "kitchen", "lamp_dev" as never),
    entity("light.attic", "Dachlicht", "attic"),
    entity("sensor.cellar", "Kellerfühler", "cellar"),
  ] as unknown as typeof lookups.entities;
  const fillStore = useBlueprintFillStore();
  fillStore.devices = [device("lamp_dev", "Deckenlampe", "kitchen")];
  fillStore.fill = {
    target: { domain: "automation", path: "demo/light.yaml" },
    recipe: recipe as unknown as Recipe,
    blueprintName: "Licht",
    name: "Licht",
    icon: "",
    categoryPath: "",
    areaId: null,
    labelIds: [],
    isOn: true,
    values: { lights: value },
    suggested: [],
    marked: "lights",
  } as BlueprintFill;
  useStudioStore().category = CATEGORY_FILTER.all;
  const wrapper = mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, fillStore };
}

const row = (wrapper: ReturnType<typeof setup>["wrapper"], kind: string, id: string) =>
  wrapper.get(`[data-fill-kind="${kind}"][data-fill-candidate="${id}"]`);

describe("a target in the fill list: areas and devices as rows (Fund 59)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("offers the areas and the devices with something that fits, the area ticked", () => {
    const { wrapper } = setup({ entity_id: ["light.kitchen"], area_id: ["kitchen"] });

    expect(row(wrapper, "area", "kitchen").attributes("aria-pressed")).toBe("true");
    expect(row(wrapper, "area", "kitchen").text()).toContain("Bereich");
    expect(row(wrapper, "area", "attic").attributes("aria-pressed")).toBe("false");
    expect(row(wrapper, "device", "lamp_dev").attributes("aria-pressed")).toBe("false");
    expect(row(wrapper, "entity", "light.kitchen").attributes("aria-pressed")).toBe("true");
    // The cellar has no lamp: it does not fit, like the sensor
    expect(wrapper.find('[data-fill-kind="area"][data-fill-candidate="cellar"]').exists()).toBe(
      false,
    );
  });

  it("takes the area out alone with a click, the lamp stays", async () => {
    const { wrapper, fillStore } = setup({ entity_id: ["light.kitchen"], area_id: ["kitchen"] });

    await row(wrapper, "area", "kitchen").trigger("click");

    expect(fillStore.fill?.values.lights).toEqual({ entity_id: ["light.kitchen"] });
  });

  it("puts an area or a device in with a click, under its own key", async () => {
    const { wrapper, fillStore } = setup({ entity_id: ["light.kitchen"] });

    await row(wrapper, "area", "attic").trigger("click");
    await row(wrapper, "device", "lamp_dev").trigger("click");

    expect(fillStore.fill?.values.lights).toEqual({
      entity_id: ["light.kitchen"],
      area_id: ["attic"],
      device_id: ["lamp_dev"],
    });
  });

  it("keeps floors and labels and names them over the rows", async () => {
    const value = { area_id: "kitchen", floor_id: ["ground"], label_id: "night" };
    const { wrapper, fillStore } = setup(value);

    expect(wrapper.get("[data-fill-target-rest]").text()).toBe(
      "Steht auch im Ziel, hier ohne eigene Zeile: Etage „Erdgeschoss“, Label „Nacht“. Es bleibt drin, bis du das Ziel mit „×“ an der Kachel leerst.",
    );
    await row(wrapper, "area", "kitchen").trigger("click");
    expect(fillStore.fill?.values.lights).toEqual({ floor_id: ["ground"], label_id: "night" });
  });

  it("names an area the home does not know any more, and what the target leaves out", () => {
    const { wrapper } = setup({ area_id: ["gone"], exclude: { entity_id: ["light.attic"] } });

    expect(wrapper.get("[data-fill-target-rest]").text()).toContain(
      "ohne „Dachlicht“, Bereich „gone“.",
    );
  });

  it("says nothing more when every part has a row", () => {
    const { wrapper } = setup({ entity_id: ["light.kitchen"], area_id: ["kitchen"] });

    expect(wrapper.find("[data-fill-target-rest]").exists()).toBe(false);
  });
});

/**
 * Fund 102 (0.17.3) with the owner's words of 21.12. (Fund 64, Nachtrag): `all` has no row in the
 * list; the line over the rows names it as the picker does, with what a row does to it, and a lamp
 * taken from the list takes its place (HA reads `all` only alone).
 */
describe("a target with `all` in the fill list (Fund 102)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const word = "Im Ziel: „Alle Entitäten“ (steht nur allein, eine andere Auswahl ersetzt es).";

  it("names `all` in the app's words, never as the raw word", () => {
    const { wrapper } = setup({ entity_id: "all" });

    expect(wrapper.get("[data-fill-target-rest]").text()).toBe(word);
  });

  it("a lamp from the list takes its place, and the line goes", async () => {
    const { wrapper, fillStore } = setup({ entity_id: "all" });

    await row(wrapper, "entity", "light.kitchen").trigger("click");

    expect(fillStore.fill?.values.lights).toEqual({ entity_id: ["light.kitchen"] });
    expect(wrapper.find("[data-fill-target-rest]").exists()).toBe(false);
  });

  it("says the rest beside it as before", () => {
    const { wrapper } = setup({ entity_id: ["all"], floor_id: "ground" });

    expect(wrapper.get("[data-fill-target-rest]").text()).toBe(
      `${word} Steht auch im Ziel, hier ohne eigene Zeile: Etage „Erdgeschoss“. Es bleibt drin, bis du das Ziel mit „×“ an der Kachel leerst.`,
    );
  });
});
