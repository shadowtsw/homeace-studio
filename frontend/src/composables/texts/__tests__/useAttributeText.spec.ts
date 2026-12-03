// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia, type Pinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import es from "@/locales/es";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EntityOption } from "@/types/editor";
import type { AttributeText } from "@/utils/flow/stateWords";

import { useAttributeText } from "../useAttributeText";

let pinia: Pinia;

function attributeText(locale = "de"): AttributeText {
  const holder: { text?: AttributeText } = {};
  const Reader = defineComponent({
    setup() {
      holder.text = useAttributeText();
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale, messages: { de, es } });
  mount(Reader, { global: { plugins: [pinia, i18n] } });
  if (!holder.text) throw new Error("no texts");

  return holder.text;
}

describe("useAttributeText", () => {
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    useSettingsStore().locale = "de";
    useEditorStore().catalogs = {
      de: {
        triggers: {},
        conditions: {},
        actions: {},
        attributes: {
          climate: { fan_mode: "Lüftermodus" },
          light: { brightness: "Helligkeit" },
          fan: { percentage: "Geschwindigkeit" },
          "demo.climate.ubercool": { fan_mode: "Gebläse" },
        },
      },
    };
  });

  const name = (attribute: string, ...entityIds: string[]) =>
    attributeText()({ attribute, of: { entityIds } });

  it("has HA's names, first those of the integration", () => {
    expect(name("fan_mode", "climate.bad")).toBe("Lüftermodus");

    const statePlaces = ["demo.climate.ubercool"];
    useLookupsStore().entities = [{ entityId: "climate.bad", statePlaces } as EntityOption];
    expect(name("fan_mode", "climate.bad")).toBe("Gebläse");
    expect(name("fan_mode", "climate.bad", "climate.flur")).toBe("Gebläse / Lüftermodus");
  });

  it("has names of our own for what every entity can have, HA does not hand those out", () => {
    expect(name("friendly_name", "light.flur")).toBe("Anzeigename");
    expect(name("icon", "light.flur")).toBe("Symbol");
  });

  it("says what HA's own page says, also where HA changed the word with a release", () => {
    const catalog = { triggers: {}, conditions: {}, actions: {}, attributes: {} };
    const friendlyName = (haVersion?: string) => {
      useSettingsStore().locale = "es";
      useEditorStore().catalogs = { es: { ...catalog, ...(haVersion ? { haVersion } : {}) } };
      return attributeText("es")({ attribute: "friendly_name", of: { entityIds: ["sun.sun"] } });
    };

    expect(friendlyName("2026.12.0")).toBe("Nombre descriptivo");
    expect(friendlyName("2026.11.3")).toBe("Nombre (alias)");
    expect(friendlyName()).toBe("Nombre descriptivo");
  });

  it("makes a name of the attribute where nobody has one, as HA does", () => {
    expect(name("next_rising", "sun.sun")).toBe("Next rising");
    expect(name("ip_address", "device_tracker.x")).toBe("IP address");
    expect(name("gps_accuracy", "device_tracker.x")).toBe("GPS accuracy");
    expect(name("Sonderwert", "sensor.x")).toBe("Sonderwert");
  });
});
