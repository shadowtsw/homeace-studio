// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia, type Pinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EditorCatalog, EntityOption, Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";
import type { StateText } from "@/utils/flow/stateWords";

import { useStateText } from "../useStateText";

let pinia: Pinia;

function stateText(): StateText {
  const holder: { text?: StateText } = {};
  const Reader = defineComponent({
    setup() {
      holder.text = useStateText();
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  mount(Reader, { global: { plugins: [pinia, i18n] } });
  if (!holder.text) throw new Error("no texts");

  return holder.text;
}

const catalog = (states: EditorCatalog["states"]): EditorCatalog => ({
  triggers: {},
  conditions: {},
  actions: {},
  states,
});

describe("useStateText", () => {
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    useSettingsStore().locale = "de";
    useEditorStore().catalogs = {
      de: catalog({
        sun: { below_horizon: "Unter dem Horizont" },
        light: { on: "Ein", off: "Aus" },
        timer: { idle: "Leerlauf" },
        "timer.kitchen": { idle: "Ofen aus" },
        "binary_sensor.door": { on: "Geöffnet" },
        "climate:fan_mode": { high: "Hoch" },
      }),
      en: catalog({ sun: { below_horizon: "Below horizon" } }),
    };
  });

  const of = (...entityIds: string[]) => ({ entityIds });

  it("reads in HA's words, in the language of the UI", () => {
    const text = stateText();
    const sun = { state: "below_horizon", of: of("sun.sun") };

    expect(text(sun)).toBe("Unter dem Horizont");
    useSettingsStore().locale = "en";
    expect(text(sun)).toBe("Below horizon");
  });

  it("knows where an entity's words are from the entities, the entries or the open flow", () => {
    const text = stateText();
    const lookups = useLookupsStore();
    const statePlaces = ["binary_sensor.door"];
    const words = () => [
      text({ state: "on", of: of("binary_sensor.entity") }),
      text({ state: "idle", of: of("timer.entry") }),
      text({ state: "on", of: of("binary_sensor.flow") }),
    ];
    expect(words()).toEqual(["on", "Leerlauf", "on"]);

    lookups.entities = [{ entityId: "binary_sensor.entity", statePlaces } as EntityOption];
    useEntriesStore().entries = [
      { entityId: "timer.entry", statePlaces: ["timer.kitchen"] } as Entry,
    ];
    useEditorStore().flow = { statePlaces: { "binary_sensor.flow": statePlaces } } as never as Flow;
    expect(words()).toEqual(["Geöffnet", "Ofen aus", "Geöffnet"]);
  });

  it("has own words for an entity that is not there, but not for the value of an attribute", () => {
    const text = stateText();

    expect(text({ state: "unavailable", of: of("light.flur") })).toBe("nicht erreichbar");
    expect(text({ state: "unknown" })).toBe("unbekannt");
    expect(text({ state: "unknown", of: { ...of("light.flur"), attribute: "x" } })).toBe("unknown");
    expect(text({ state: "high", of: { ...of("climate.bad"), attribute: "fan_mode" } })).toBe(
      "Hoch",
    );
  });

  it("has own words for on and off only where HA's are not to be had", () => {
    const text = stateText();

    // HA has none for a list the user makes up, so "on" is just what it is called
    expect(text({ state: "on", of: of("input_select.modus") })).toBe("on");
    expect(text({ state: "on" })).toBe("an");

    useEditorStore().catalogs = {};
    expect(text({ state: "off", of: of("light.flur") })).toBe("aus");
  });

  it("leaves everything else as it is, also what is a word somewhere else", () => {
    const text = stateText();

    expect(text({ state: "Urlaub", of: of("input_select.modus") })).toBe("Urlaub");
    // "Sunday" is called "sun" in HA, and has the word "So" where days are chosen
    expect(text({ state: "sun", of: of("sensor.planet") })).toBe("sun");
    expect(text({ state: "21.5", of: of("sensor.t"), unit: "°C" })).toBe("21,5 °C");
    expect(text({ state: "21.5", of: of("input_number.t") })).toBe("21.5");
  });
});
