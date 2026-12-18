// @vitest-environment jsdom
// The line under the field of a state window (0.17.0, Fund 43): a typed text that is no state, and a
// stored word with the link that puts its state in its place.
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import en from "@/locales/en";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EntityOption, StateSource, StateWords } from "@/types/editor";

import ChipEditorPopover from "../ChipEditorPopover.vue";

window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;

const GERMAN: StateWords = {
  binary_sensor: { on: "Ein", off: "Aus" },
  "binary_sensor.motion": { on: "Erkannt", off: "Frei" },
  person: { home: "Zu Hause", not_home: "Abwesend" },
  alarm_control_panel: {
    disarmed: "Deaktiviert",
    armed_home: "Aktiv, zu Hause",
    armed_away: "Aktiv, abwesend",
    arming: "Wird aktiviert",
    triggered: "Ausgelöst",
  },
  sensor: { on: "Ein", off: "Aus" },
};
const ENGLISH: StateWords = {
  binary_sensor: { on: "On", off: "Off" },
  "binary_sensor.motion": { on: "Detected", off: "Clear" },
};
const ENTITIES = [
  {
    entityId: "binary_sensor.bad",
    state: "off",
    deviceClass: "motion",
    statePlaces: ["binary_sensor.motion"],
  },
  { entityId: "person.tim", state: "home" },
  { entityId: "sensor.text", state: "offen" },
  { entityId: "input_select.modus", state: "Alltag", options: ["Alltag", "Urlaub"] },
].map((entity) => ({ options: null, deviceClass: null, ...entity }) as EntityOption);

/** A motion sensor as an ingredient, by its selector. */
const MOTION: StateSource = { entityIds: [], places: [["binary_sensor.motion", "binary_sensor"]] };
const ANYTHING: StateSource = { entityIds: [], places: [], isOpen: true };

type Options = { of: StateSource; value?: unknown; locale?: "de" | "en"; states?: StateWords };

function open({ of, value, locale = "de", states }: Options) {
  const pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = locale;
  const catalog = { triggers: {}, conditions: {}, actions: {}, attributes: {} };
  useEditorStore().catalogs = {
    de: { ...catalog, states: states ?? GERMAN },
    en: { ...catalog, states: ENGLISH },
  };
  useLookupsStore().entities = ENTITIES;
  useLookupsStore().loadEntities = async () => undefined;
  const wrapper = mount(ChipEditorPopover, {
    props: {
      edit: {
        path: ["conditions", 0, "state"],
        title: "ist",
        value,
        isRemovable: false,
        editor: { type: "values", stateOf: of },
      },
      anchor: document.body,
      isTechnicalDetailsVisible: false,
      usedIds: [],
      areaId: null,
    },
    global: {
      plugins: [pinia, createI18n({ legacy: false, locale, messages: { de, en } })],
      stubs: { teleport: true },
    },
  });
  const note = () => wrapper.find("[data-state-note]");

  return {
    /** The line's text without the link; null when the window has no such line. */
    note: () =>
      note().exists()
        ? note()
            .text()
            .replace(replaceLink().exists() ? replaceLink().text() : "", "")
            .trim()
        : null,
    link: () => (replaceLink().exists() ? replaceLink().text() : null),
    replace: () => replaceLink().trigger("click"),
    chosen: () =>
      wrapper.findAll(".values-editor__item").map((item) => item.attributes("data-value")),
    type: (text: string) => wrapper.get(".values-editor__new input").setValue(text),
    add: () => wrapper.get(".values-editor__new button").trigger("click"),
    canApply: () => wrapper.get(".btn--primary").attributes("disabled") === undefined,
    apply: () => wrapper.get(".btn--primary").trigger("click"),
    sent: () => wrapper.emitted("apply")?.map(([sent]) => sent) ?? [],
  };

  function replaceLink() {
    return wrapper.find("[data-state-replace]");
  }
}

const typedInto = async (options: Options, text: string) => {
  const view = open(options);
  await view.type(text);
  return view;
};

describe("a typed text that is no state", () => {
  const HINT =
    "Wird so gespeichert: „Bewegung“. Ein Bewegungsmelder kennt nur „Erkannt“ und „Frei“.";

  it("says what is saved and what the thing knows, and refuses nothing", async () => {
    const view = await typedInto({ of: MOTION }, "Bewegung");
    expect(view.note()).toBe(HINT);
    expect(view.link()).toBeNull();
    expect(view.canApply()).toBe(true);
    await view.apply();
    expect(view.sent()).toEqual(["Bewegung"]);
  });

  it("stays while the text is among the chosen ones, and when the window opens with it", async () => {
    const view = await typedInto({ of: MOTION }, "Bewegung");
    await view.add();
    expect(view.chosen()).toEqual(["Bewegung"]);
    expect(view.note()).toBe(HINT);
    expect(open({ of: MOTION, value: "Bewegung" }).note()).toBe(HINT);
  });

  it("says it for the word of another language", async () => {
    expect((await typedInto({ of: MOTION }, "Detected")).note()).toContain("„Detected“");
    const english = await typedInto({ of: MOTION, locale: "en" }, "Erkannt");
    expect(english.note()).toBe(
      "Saved exactly as typed: “Erkannt”. A motion sensor only knows “Detected” and “Clear”.",
    );
  });

  it.each(["on", "off", "Erkannt", "frei", "Ein", "unavailable", "nicht erreichbar"])(
    "says nothing for a state and for a word of the UI language, which becomes its state: %s",
    async (text) => {
      expect((await typedInto({ of: MOTION }, text)).note()).toBe("");
    },
  );

  it("keeps its room from the start, so nothing below moves", () => {
    expect(open({ of: MOTION }).note()).toBe("");
  });

  it("says the same at a real entity, also one HomeAce does not know", async () => {
    const known = await typedInto({ of: { entityIds: ["binary_sensor.bad"] } }, "Bewegung");
    expect(known.note()).toBe(HINT);
    const gone = await typedInto({ of: { entityIds: ["binary_sensor.geloescht"] } }, "Erkannt");
    expect(gone.note()).toBe(
      "Wird so gespeichert: „Erkannt“. Ein Sensor mit an/aus kennt nur „Ein“ und „Aus“.",
    );
  });

  it("names the options of a selection, and points at the suggestions where there are many", async () => {
    const selection = await typedInto({ of: { entityIds: ["input_select.modus"] } }, "Party");
    expect(selection.note()).toContain("Ein Auswahl-Helfer kennt nur „Alltag“ und „Urlaub“.");
    const alarm = { entityIds: [], places: [["alarm_control_panel"]] };
    expect((await typedInto({ of: alarm }, "scharf")).note()).toBe(
      "Wird so gespeichert: „scharf“. Was hier möglich ist, steht unter „Vorschläge“.",
    );
    // HA has a word for it, though it is not among the usual ones
    expect((await typedInto({ of: alarm }, "arming")).note()).toBe("");
  });
});

describe("a stored word that stands for a state", () => {
  it("offers its state with one click, and nothing is sent before", async () => {
    const view = open({ of: MOTION, value: "Erkannt" });
    expect(view.note()).toBe("Home Assistant kennt „Erkannt“ nicht als Zustand.");
    expect(view.link()).toBe("Ersetzen durch „Erkannt“ (on)");

    await view.replace();
    await nextTick();
    expect(view.chosen()).toEqual(["on"]);
    expect(view.note()).toBe("");
    expect(view.sent()).toEqual([]);

    await view.apply();
    expect(view.sent()).toEqual(["on"]);
  });

  it("keeps a list a list, and a state that is there already stays once", async () => {
    const view = open({ of: MOTION, value: ["Erkannt", "off"] });
    await view.replace();
    expect([...view.chosen()].sort()).toEqual(["off", "on"]);
    const both = open({ of: MOTION, value: ["Erkannt", "on"] });
    await both.replace();
    expect(both.chosen()).toEqual(["on"]);
    await both.apply();
    expect(both.sent()).toEqual([["on"]]);
  });

  it("changes nothing when it is left alone", async () => {
    const view = open({ of: MOTION, value: "Erkannt" });
    await view.apply();
    expect(view.sent()).toEqual([]);
  });
});

describe("where nobody can list the states", () => {
  it("has no line at a sensor or an attribute: any text is a value there", () => {
    expect(open({ of: { entityIds: ["sensor.text"] }, value: "Ein" }).note()).toBeNull();
    const attribute = { entityIds: ["binary_sensor.bad"], attribute: "mode" };
    expect(open({ of: attribute, value: "Erkannt" }).note()).toBeNull();
  });

  it("at an ingredient of any kind, only a word HA shows for something is worth a line", async () => {
    expect((await typedInto({ of: ANYTHING }, "Erkannt")).note()).toBe(
      "Wird so gespeichert: „Erkannt“. Welche Zustände hier möglich sind, weiß HomeAce nicht.",
    );
  });

  it.each(["Party", "on", "armed_home"])(
    "says nothing there for any other text: %s",
    async (text) => {
      expect((await typedInto({ of: ANYTHING }, text)).note()).toBe("");
    },
  );

  it("a selection that is only an example does not say what the others can be", async () => {
    const example = { entityIds: ["input_select.modus"], isOpen: true };
    expect((await typedInto({ of: example }, "Party")).note()).toBe("");
  });

  it("a person can be in any zone", async () => {
    const person = { entityIds: ["person.tim"] };
    expect((await typedInto({ of: person }, "Arbeit")).note()).toBe("");
    expect(open({ of: person, value: "Zu Hause" }).link()).toBe("Ersetzen durch „Zu Hause“ (home)");
  });

  it("leaves alone what is no word: a helper HA reads, an ingredient, and while HA's words are missing", () => {
    expect(open({ of: MOTION, value: "input_select.modus" }).note()).toBe("");
    expect(open({ of: MOTION, value: "homeace_input.ziel" }).note()).toBe("");
    expect(open({ of: MOTION, value: "Erkannt", states: {} }).note()).toBe("");
  });
});
