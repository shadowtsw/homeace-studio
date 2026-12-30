// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia, type Pinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EntityOption } from "@/types/editor";

import { useCurrentStateText, type CurrentStateText } from "../useCurrentStateText";

let pinia: Pinia;

/** Shows the text of one state, the way a row of a list does. */
function show(entity: Parameters<CurrentStateText>[0]) {
  const Row = defineComponent({
    setup() {
      const text = useCurrentStateText();
      return () => text(entity);
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });

  return mount(Row, { global: { plugins: [pinia, i18n] } });
}

function text(entityId: string, state: string, unit: string | null = null): string {
  const row = show({ entityId, state, unit });
  const shown = row.text();
  // The clock all rows share stops with the last one
  row.unmount();

  return shown;
}

const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 28).toISOString();

describe("useCurrentStateText", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 1, 15, 0) });
    pinia = createPinia();
    setActivePinia(pinia);
    useSettingsStore().locale = "de";
    useEditorStore().catalogs = {
      de: {
        triggers: {},
        conditions: {},
        actions: {},
        states: { timer: { idle: "Leerlauf" } },
      },
    };
  });

  afterEach(() => vi.useRealTimers());

  it("says states in HA's words and values with their unit in the language of the UI", () => {
    expect(text("timer.licht", "idle")).toBe("Leerlauf");
    expect(text("timer.licht", "unavailable")).toBe("nicht erreichbar");
    expect(text("sensor.t", "21.5", "°C")).toBe("21,5 °C");
    expect(text("input_number.t", "21.5")).toBe("21.5");
    expect(text("sensor.text", "irgendwas")).toBe("irgendwas");
  });

  it("says that the value of a password helper is hidden, whatever else is known of it", () => {
    const row = show({ entityId: "input_text.pin", state: "", isStateHidden: true, unit: "°C" });
    expect(row.text()).toBe("verdeckt");
    row.unmount();
  });

  it("says when a moment is, of sensors, buttons and scenes", () => {
    expect(text("sensor.sun_next_dawn", at(2, 7))).toBe("Morgen, 07:28");
    expect(text("input_button.licht", at(1, 9))).toBe("Heute, 09:28");
    expect(text("scene.abend", "unknown")).toBe("unbekannt");
  });

  it("says the date and time of helpers, but not of a text that only looks like one", () => {
    expect(text("input_datetime.wecker", "07:00:00")).toBe("07:00");
    expect(text("input_datetime.weihnachten", "2026-12-24")).toBe("24. Dez.");
    expect(text("sensor.text", "2026-12-24")).toBe("2026-12-24");
    expect(text("input_text.notiz", "07:00:00")).toBe("07:00:00");

    const statePlaces = ["sensor.date"];
    useLookupsStore().entities = [{ entityId: "sensor.abholung", statePlaces } as EntityOption];
    expect(text("sensor.abholung", "2026-12-24")).toBe("24. Dez.");
  });

  it("says what an event entity got and when, the kind in HA's word where it has one (finding 11)", () => {
    const say = (entity: Parameters<CurrentStateText>[0]) => {
      const row = show(entity);
      const shown = row.text();
      row.unmount();
      return shown;
    };
    useEditorStore().catalogs.de!.states = {
      "matter.event.button:event_type": { multi_press_1: "Einfachdruck" },
    };
    const statePlaces = ["matter.event.button"];
    useLookupsStore().entities = [{ entityId: "event.taster", statePlaces } as EntityOption];

    // Zigbee2MQTT sends raw words, HA shows them raw too
    expect(
      say({ entityId: "event.somrig_action", state: at(1, 14), eventType: "2_short_release" }),
    ).toBe("2_short_release · Heute, 14:28");
    expect(say({ entityId: "event.taster", state: at(1, 9), eventType: "multi_press_1" })).toBe(
      "Einfachdruck · Heute, 09:28",
    );
    // Never fired since HA started: as HA says it
    expect(say({ entityId: "event.klingel", state: "unknown" })).toBe("unbekannt");
  });

  it("does not still say 'today' tomorrow", async () => {
    const row = show({ entityId: "sensor.x", state: at(1, 23) });
    expect(row.text()).toBe("Heute, 23:28");

    vi.setSystemTime(new Date(2026, 11, 2, 0, 1));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(row.text()).toBe("Gestern, 23:28");
    row.unmount();
  });
});
