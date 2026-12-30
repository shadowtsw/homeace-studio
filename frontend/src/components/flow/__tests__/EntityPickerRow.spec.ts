// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntityPickerRow from "../EntityPickerRow.vue";

const option = (entityId: string, state = "on"): EntityOption =>
  ({ entityId, name: entityId, domain: entityId.split(".")[0], state, unit: null }) as EntityOption;

function setup(
  entity: EntityOption,
  flags: {
    isTechnicalDetailsVisible?: boolean;
    isDoubleName?: boolean;
    place?: string;
    isInDeviceCard?: boolean;
  } = {},
) {
  return mount(EntityPickerRow, {
    props: {
      entity,
      label: "Name",
      place: "Terrasse",
      isSelected: false,
      isTechnicalDetailsVisible: false,
      isDoubleName: false,
      ...flags,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("EntityPickerRow (0.17.1, Code-Prüfung)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('shows a script like the normal list: colored by kind, "Skript · Bereich"', () => {
    useEntriesStore().entries = [
      { entityId: "script.evening", kind: "script", domain: "script", icon: null } as Entry,
    ];
    const wrapper = setup(option("script.evening"));

    expect(wrapper.find(".thing-face--entry").exists()).toBe(true);
    expect(wrapper.get(".thing-face__icon").classes()).toContain("kind-script");
    expect(wrapper.get(".thing-face__sub").text()).toBe("Skript · Terrasse");
  });

  it("leaves an entity as it is: grey symbol, the area below", () => {
    const wrapper = setup(option("light.lamp"));

    expect(wrapper.find(".thing-face--entity").exists()).toBe(true);
    expect(wrapper.get(".thing-face__sub").text()).toBe("Terrasse");
  });

  it('shows "nicht verfügbar" in the warning color', () => {
    const wrapper = setup(option("light.lamp", "unavailable"));

    expect(wrapper.get(".thing-face__state").classes()).toContain("thing-face__state--off");
  });
});

describe("EntityPickerRow: the device of a cryptic name", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const thermometer = (extra: Partial<EntityOption> = {}): EntityOption => ({
    ...option("sensor.lumi_0x1a2b"),
    deviceName: "Aqara Thermometer",
    areaId: "kueche",
    areaName: "Terrasse",
    ...extra,
  });
  const sub = (wrapper: ReturnType<typeof setup>) => wrapper.get(".thing-face__sub").text();

  it("puts the device before the area", () => {
    expect(sub(setup(thermometer()))).toBe("Aqara Thermometer · Terrasse");
  });

  it("shows only the device without an area", () => {
    const wrapper = setup(thermometer({ areaId: null, areaName: null }), { place: "Ohne Bereich" });

    expect(sub(wrapper)).toBe("Aqara Thermometer");
  });

  it("leaves it out where the name says it, and inside the card of the device", () => {
    expect(sub(setup(thermometer({ deviceName: "name" })))).toBe("Terrasse");
    expect(sub(setup(thermometer(), { isInDeviceCard: true }))).toBe("Terrasse");
  });
});

describe("EntityPickerRow: same name twice (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const sub = (wrapper: ReturnType<typeof setup>) =>
    wrapper.get(".thing-face__sub").text().replace(/\s+/g, " ");

  it("shows the ID in the second line without technical details, after the area", () => {
    const wrapper = setup(option("sensor.mitte_temperatur_2"), { isDoubleName: true });

    expect(sub(wrapper)).toBe("Terrasse · sensor.mitte_temperatur_2");
    expect(wrapper.get(".thing-face__sub .mono").text()).toBe("sensor.mitte_temperatur_2");
  });

  it("shows it once when technical details are on as well", () => {
    const wrapper = setup(option("sensor.mitte_temperatur_2"), {
      isDoubleName: true,
      isTechnicalDetailsVisible: true,
    });

    expect(wrapper.findAll(".mono")).toHaveLength(1);
    expect(sub(wrapper)).toBe("Terrasse · sensor.mitte_temperatur_2");
  });

  it("is the whole second line where the row has no area line (inside an area)", () => {
    const wrapper = setup(option("sensor.mitte_temperatur_2"), {
      isDoubleName: true,
      place: undefined,
    });

    expect(sub(wrapper)).toBe("sensor.mitte_temperatur_2");
  });

  it("stays without ID for a name of its own", () => {
    const wrapper = setup(option("sensor.mitte_batterie"));

    expect(wrapper.find(".mono").exists()).toBe(false);
    expect(sub(wrapper)).toBe("Terrasse");
  });
});
