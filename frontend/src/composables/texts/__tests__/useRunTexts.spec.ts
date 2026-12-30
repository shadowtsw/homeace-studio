// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EntityOption } from "@/types/editor";
import type { BlockRunState } from "@/utils/runs/runStates";

import { useRunTexts } from "../useRunTexts";

const MOTION = "binary_sensor.bad_bewegung";

/** What the run says about a condition at a motion sensor. */
function noteOf(state: Partial<BlockRunState>): string {
  const pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = "de";
  useEditorStore().catalogs = {
    de: {
      triggers: {},
      conditions: {},
      actions: {},
      states: {
        binary_sensor: { on: "Ein", off: "Aus" },
        // Two states with one word: only their raw values tell them apart
        "binary_sensor.motion": { on: "Erkannt", off: "Frei", clear: "Frei" },
      },
      attributes: {},
    },
  };
  useLookupsStore().entities = [
    { entityId: MOTION, state: "on", options: null, statePlaces: ["binary_sensor.motion"] },
  ] as EntityOption[];
  let texts!: ReturnType<typeof useRunTexts>;
  mount(
    defineComponent({
      setup() {
        texts = useRunTexts();
        return () => null;
      },
    }),
    {
      global: { plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })] },
    },
  );

  return texts.noteOf({
    status: "failed",
    delaySeconds: null,
    choice: null,
    of: { entityIds: [MOTION] },
    ...state,
  } as BlockRunState);
}

describe("what a run says about a condition that was not met", () => {
  it("names the state beside its word when the wanted text reads the same (Fund 43)", () => {
    expect(noteOf({ value: "on", wanted: "Erkannt" })).toBe(
      "Nicht erfüllt: war „Erkannt“ (on), verlangt wird der Text „Erkannt“",
    );
  });

  it("names both states when they share a word", () => {
    expect(noteOf({ value: "off", wanted: "clear" })).toBe(
      "Nicht erfüllt: war „Frei“ (off), verlangt: „Frei“ (clear)",
    );
  });

  it("says that the value of a password helper is hidden, never an empty one", () => {
    const hidden = { value: null, wanted: null, of: null, isValueHidden: true } as const;

    expect(noteOf(hidden)).toBe("Nicht erfüllt: Wert verdeckt");
    expect(noteOf({ ...hidden, status: "passed" })).toBe("Erfüllt: Wert verdeckt");
  });

  it("stays as it was when the words differ, and when it was met", () => {
    expect(noteOf({ value: "off", wanted: "on" })).toBe(
      "Nicht erfüllt: war „Frei“, verlangt: Erkannt",
    );
    expect(noteOf({ status: "passed", value: "on", wanted: "on" })).toBe("Erfüllt: war „Erkannt“");
  });
});

describe("useRunTexts: how a wait with lists of its own ended (HA 2027.1)", () => {
  it("names the branch in the words of the flow", () => {
    expect(noteOf({ status: "done", choice: "on_complete" })).toBe("Eingetreten");
    expect(noteOf({ status: "done", choice: "on_timeout" })).toBe("Zeit abgelaufen");
  });
});
