// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EntityOption } from "@/types/editor";

import FillListRow from "../FillListRow.vue";

const option = (entityId: string, state: string): EntityOption =>
  ({
    entityId,
    name: entityId,
    shortName: entityId,
    domain: "light",
    state,
    unit: null,
  }) as EntityOption;

function setup(entityId: string, state: string) {
  useLookupsStore().entities = [option(entityId, state)];

  return mount(FillListRow, {
    props: {
      row: { id: entityId, name: entityId, areaId: null, folder: null, isDevice: false },
      isChosen: false,
      areaName: null,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("FillListRow: the state (0.17.1, Code-Prüfung)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('shows "nicht verfügbar" in the warning color', () => {
    const wrapper = setup("light.lamp", "unavailable");

    expect(wrapper.get(".thing-face__state").classes()).toContain("thing-face__state--off");
  });

  it("leaves a state that is there in the normal color", () => {
    const wrapper = setup("light.lamp", "on");

    expect(wrapper.get(".thing-face__state").classes()).not.toContain("thing-face__state--off");
  });
});

describe("FillListRow: same name twice (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const sensor = (entityId: string, name: string): EntityOption =>
    ({
      ...option(entityId, "20"),
      name,
      shortName: name.replace("Thermostat Mitte ", ""),
      deviceName: "Thermostat Mitte",
    }) as EntityOption;

  function secondLine(entityId: string, isTechnical = false) {
    useLookupsStore().entities = [
      sensor("sensor.mitte_temperatur", "Thermostat Mitte Temperatur"),
      sensor("sensor.mitte_temperatur_2", "Thermostat Mitte Temperatur"),
      sensor("sensor.mitte_batterie", "Thermostat Mitte Batterie"),
    ];
    useSettingsStore().isTechnicalDetailsVisible = isTechnical;
    const wrapper = mount(FillListRow, {
      props: {
        row: { id: entityId, name: entityId, areaId: null, folder: null, isDevice: false },
        isChosen: false,
        areaName: "Flur",
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    return wrapper.get(".thing-face__sub");
  }

  it("shows the ID in the second line without technical details, as they would", () => {
    expect(secondLine("sensor.mitte_temperatur").text()).toBe("sensor.mitte_temperatur");
    expect(secondLine("sensor.mitte_temperatur_2").text()).toBe("sensor.mitte_temperatur_2");
    expect(secondLine("sensor.mitte_temperatur_2", true).text()).toBe("sensor.mitte_temperatur_2");
  });

  it("sets the ID in the mono font, as every other row does", () => {
    expect(secondLine("sensor.mitte_temperatur").find(".mono").text()).toBe(
      "sensor.mitte_temperatur",
    );
    expect(secondLine("sensor.mitte_batterie").find(".mono").exists()).toBe(false);
  });

  it("keeps device and area for a name of its own", () => {
    expect(secondLine("sensor.mitte_batterie").text()).toBe("Thermostat Mitte · Flur");
  });
});

describe("FillListRow: the device of a cryptic name", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("does not repeat a device the name already says", () => {
    useLookupsStore().entities = [{ ...option("light.lamp", "on"), deviceName: "light.lamp" }];
    const wrapper = mount(FillListRow, {
      props: {
        row: { id: "light.lamp", name: "Lamp", areaId: null, folder: null, isDevice: false },
        isChosen: false,
        areaName: "Flur",
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    expect(wrapper.get(".thing-face__sub").text()).toBe("Flur");
  });
});
