// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import EntityPicker from "../EntityPicker.vue";

const lamp = {
  entityId: "light.kitchen",
  name: "Küche",
  domain: "light",
  state: "on",
  unit: null,
} as EntityOption;

function rowsFor(selected: string[]) {
  const wrapper = mount(EntityPicker, {
    props: {
      entities: [lamp],
      selected,
      domains: ["light"],
      usedIds: [],
      areaId: null,
      canPickArea: false,
      isTechnicalDetailsVisible: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  // The rows of what is picked without an entity come first, before suggestions and results
  return wrapper
    .findAll(".entity-picker__row")
    .filter((row) => !row.text().includes("Küche"))
    .map((row) => ({
      name: row.get("b").text(),
      note: row.get("small").text(),
      isGone: row.classes().includes("entity-picker__row--gone"),
    }));
}

describe("the picker names HA's words for every and no entity (0.17.3, Fund 64)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("`all` in the app's words, saying before the click that a pick replaces it", () => {
    expect(rowsFor(["all"])).toEqual([
      {
        name: "Alle Entitäten",
        note: "steht nur allein, eine andere Auswahl ersetzt es",
        isGone: false,
      },
    ]);
    expect(rowsFor(["none"])[0]?.name).toBe("Keine Entität");
  });

  it("an entity HA no longer has is still one that is gone", () => {
    expect(rowsFor(["light.old"])).toEqual([
      { name: "light.old", note: "Gibt es in Home Assistant nicht mehr", isGone: true },
    ]);
  });
});

describe("the picker shows the ID of entities with one name (0.17.3, same name twice)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const sensor = (entityId: string, name: string) =>
    ({
      entityId,
      name,
      shortName: name,
      domain: "sensor",
      state: "20",
      unit: null,
    }) as EntityOption;

  it("for both of them and not for a third, whatever the picker itself lists", () => {
    const twins = [
      sensor("sensor.mitte_temperatur", "Thermostat Mitte Temperatur"),
      sensor("sensor.mitte_temperatur_2", "Thermostat Mitte Temperatur"),
    ];
    const single = sensor("sensor.mitte_batterie", "Thermostat Mitte Batterie");
    // The home has both; this picker lists only one of the two (its field allows no more)
    useLookupsStore().entities = [...twins, single];
    const wrapper = mount(EntityPicker, {
      props: {
        entities: [twins[1]!, single],
        selected: [],
        domains: ["sensor"],
        usedIds: ["sensor.mitte_temperatur_2", "sensor.mitte_batterie"],
        areaId: null,
        canPickArea: false,
        isTechnicalDetailsVisible: false,
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    const ids = wrapper.findAll(".picker-row .mono").map((id) => id.text());
    expect(wrapper.findAll(".picker-row")).toHaveLength(2);
    expect(ids).toEqual(["sensor.mitte_temperatur_2"]);
  });
});
