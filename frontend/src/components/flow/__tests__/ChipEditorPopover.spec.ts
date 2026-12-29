// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { fetchAttributes } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { ChipEdit, EditVariant, EntityOption, StateWords, ValueEditor } from "@/types/editor";

import ChipEditorPopover from "../ChipEditorPopover.vue";
import EntityPicker from "../EntityPicker.vue";

vi.mock("@/services/editorService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchAttributes: vi.fn<() => Promise<Record<string, string[]>>>(),
}));

// jsdom lays nothing out, so it watches neither sizes nor media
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

const TEXT: ValueEditor = { type: "text", isMultiline: false };
const WEEKDAYS: ValueEditor = {
  type: "choice",
  options: ["mon", "tue", "wed"].map((value) => ({ value, label: value })),
  isMultiple: true,
};

const OFFSET: ValueEditor = { type: "duration", sign: "offset", hasDays: true };
const NO_OFFSET = { days: 0, hours: 0, minutes: 0, seconds: 0 };
const FINE: ValueEditor = { type: "duration", hasMilliseconds: true };
const STATES: ValueEditor = { type: "values", suggestions: ["on", "off"] };
const TIMES: ValueEditor = {
  type: "rows",
  input: "time",
  names: { "input_datetime.wecker": "Wecker" },
};
const EVENTS: ValueEditor = { type: "rows", input: "text", names: {} };
const SENTENCES: ValueEditor = { ...EVENTS, isSentence: true };
const TAGS: ValueEditor = {
  type: "values",
  suggestions: ["tag-1", "tag-2"],
  names: { "tag-1": "Küchentür", "tag-2": "Schreibtisch" },
};

/** HA's words for the states of a door and of the modes of a climate device. */
const WORDS: StateWords = {
  binary_sensor: { on: "Ein", off: "Aus" },
  "binary_sensor.door": { on: "Geöffnet", off: "Geschlossen" },
  climate: { off: "Aus", heat: "Heizbetrieb", cool: "Kühlbetrieb" },
  "climate:fan_mode": { auto: "Auto", high: "Hoch", low: "Niedrig" },
  sensor: { on: "Ein", off: "Aus" },
};
const ENTITIES = [
  { entityId: "binary_sensor.tuer", state: "off", statePlaces: ["binary_sensor.door"] },
  {
    entityId: "climate.bad",
    state: "heat",
    options: ["off", "heat", "cool"],
    attributeValues: { fan_mode: ["Auto", "high"] },
  },
  { entityId: "sensor.text", state: "Ein" },
].map((entity) => ({ options: null, ...entity }) as EntityOption);
const DOOR: ValueEditor = { type: "values", stateOf: { entityIds: ["binary_sensor.tuer"] } };
const MODE: ValueEditor = {
  type: "values",
  stateOf: { entityIds: ["climate.bad"] },
  isSingle: true,
  isOwnOnly: true,
};

/** A whole area beside the device: what it takes is not all known. */
const OPEN_MODE: ValueEditor = { ...MODE, stateOf: { entityIds: ["climate.bad"], isOpen: true } };

const ATTRIBUTE: ValueEditor = {
  type: "values",
  attributeOf: { entityIds: ["climate.bad"], hidden: ["hvac_modes"] },
  isSingle: true,
};

type SetupOptions = Partial<ChipEdit> & { editor: ValueEditor };

function setup(options: SetupOptions) {
  const pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = "de";
  useEditorStore().catalogs = {
    de: {
      triggers: {},
      conditions: {},
      actions: {},
      states: WORDS,
      attributes: { climate: { temperature: "Soll-Temperatur", fan_mode: "Lüftermodus" } },
    },
  };
  useLookupsStore().entities = ENTITIES;

  const edit: ChipEdit = {
    path: ["x"],
    title: "X",
    value: undefined,
    isRemovable: true,
    ...options,
  };
  const wrapper = mount(ChipEditorPopover, {
    props: {
      edit,
      anchor: document.body,
      isTechnicalDetailsVisible: false,
      usedIds: [],
      areaId: null,
    },
    global: {
      plugins: [
        pinia,
        createI18n({
          legacy: false,
          locale: "de",
          messages: { de: { picker: { states: { unavailable: "nicht erreichbar" } } } },
          missingWarn: false,
          fallbackWarn: false,
        }),
      ],
      stubs: { teleport: true },
    },
  });

  return {
    wrapper,
    input: () => wrapper.get("input, textarea"),
    apply: () => wrapper.get(".btn--primary").trigger("click"),
    /** What the typed fields show, from left to right. */
    fields: () =>
      wrapper
        .findAll<HTMLInputElement>(".chip-editor__duration input")
        .map((item) => Number(item.element.value)),
    setField: (index: number, value: string) =>
      wrapper.findAll(".chip-editor__duration input")[index]?.setValue(value),
    /** One of a few, e.g. "Vorher"; its text is the key, there are no messages here. */
    choose: (text: string) =>
      wrapper
        .findAll(".segmented__item")
        .find((item) => item.text() === text)
        ?.trigger("click"),
    chosen: () => wrapper.find(".segmented__item.is-on").text(),
    // Several values: what is chosen, the suggestions below, and the field for another one
    values: () => wrapper.findAll(".values-editor__item").map((item) => item.text()),
    removeValue: (text: string) =>
      wrapper
        .findAll(".values-editor__item")
        .find((item) => item.text() === text)
        ?.trigger("click"),
    suggest: (text: string) =>
      wrapper
        .findAll(".chip-editor__suggestion")
        .find((item) => item.text() === text)
        ?.trigger("click"),
    suggestions: () =>
      wrapper
        .findAll(".chip-editor__suggestion:not(.values-editor__any)")
        .map((item) => item.text()),
    typeValue: (text: string) => wrapper.get(".values-editor__new input").setValue(text),
    enterValue: () => wrapper.get(".values-editor__new input").trigger("keydown.enter"),
    // Several rows: what they hold (a helper by its name), and the field of one
    rows: () =>
      wrapper
        .findAll(".rows-editor__row")
        .map((row) =>
          row.find("input").exists()
            ? row.get<HTMLInputElement>("input").element.value
            : row.get(".rows-editor__name").text(),
        ),
    setRow: (index: number, text: string) =>
      wrapper.findAll(".rows-editor__row")[index]?.get("input").setValue(text),
    removeRow: (index: number) =>
      wrapper.findAll(".rows-editor__row")[index]?.get(".rows-editor__remove").trigger("click"),
    addRow: () => wrapper.get(".rows-editor__add").trigger("click"),
    /** With the place in the config the value is for. */
    sentTo: () => wrapper.emitted("apply") ?? [],
    /** What was sent: nothing, or the new value. */
    sent: () => wrapper.emitted("apply")?.map(([value]) => value) ?? [],
    isClosed: () => wrapper.emitted("close") !== undefined,
  };
}

describe("ChipEditorPopover", () => {
  it.each([
    ["a number in a text field", { editor: TEXT, value: 5 }],
    ["yes/no in a text field", { editor: TEXT, value: true }],
    ["several lines", { editor: TEXT, value: "a\nb" }],
    ["a duration as text", { editor: { type: "duration" }, value: "00:05" }],
    ["a duration as seconds", { editor: { type: "duration" }, value: 90 }],
    ["a duration with one part", { editor: { type: "duration" }, value: { minutes: 90 } }],
    ["a number", { editor: { type: "number" }, value: 1.5 }],
    ["one weekday as text", { editor: WEEKDAYS, value: "mon" }],
    ["a value that is null", { editor: { type: "number" }, value: null }],
    ["a response that is cleared", { editor: { type: "template" }, value: null }],
    ["one state", { editor: STATES, value: "on" }],
    ["one state in a list", { editor: STATES, value: ["on"] }],
    ["several states", { editor: STATES, value: ["off", "on"] }],
    ["any state", { editor: { ...STATES, hasAny: true }, value: null }],
    ["states that are no text", { editor: STATES, value: [1, true] }],
    ["one time", { editor: TIMES, value: "07:00" }],
    ["several times", { editor: TIMES, value: ["07:00", "08:00:00"] }],
    ["a helper among the times", { editor: TIMES, value: ["07:00", "input_datetime.wecker"] }],
    ["one event", { editor: EVENTS, value: "a" }],
    ["a sentence", { editor: SENTENCES, value: "licht an" }],
    ["sentences in a list", { editor: SENTENCES, value: ["licht an"] }],
    ["a sentence HA would refuse", { editor: SENTENCES, value: "licht an." }],
    ["a tag", { editor: TAGS, value: "tag-1" }],
    ["a tag nobody has a name for", { editor: TAGS, value: ["tag-9"] }],
    ["a delay with a fraction", { editor: FINE, value: { seconds: 1.5 } }],
    ["a delay in milliseconds", { editor: FINE, value: { milliseconds: 1400 } }],
    ["a delay as text with a fraction", { editor: FINE, value: "00:00:01.5" }],
  ] satisfies [string, SetupOptions][])(
    "changes nothing when nothing was changed: %s",
    async (_, options) => {
      const { apply, sent, isClosed } = setup(options);

      await apply();

      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    },
  );

  it("keeps a number a number and yes/no yes/no when they are changed", async () => {
    const count = setup({ editor: TEXT, value: 5 });
    await count.input().setValue("6");
    await count.apply();
    expect(count.sent()).toEqual([6]);

    const flag = setup({ editor: TEXT, value: true });
    await flag.input().setValue("false");
    await flag.apply();
    expect(flag.sent()).toEqual([false]);
  });

  it("keeps the line breaks of a text with several lines", async () => {
    const { input, apply, sent } = setup({ editor: TEXT, value: "eins\nzwei\n" });

    expect(input().element.tagName).toBe("TEXTAREA");
    await input().setValue((input().element as HTMLTextAreaElement).value + "drei");
    await apply();

    expect(sent()).toEqual(["eins\nzwei\ndrei"]);
  });

  it("writes a changed duration in the form it had", async () => {
    const { wrapper, apply, sent } = setup({ editor: { type: "duration" }, value: "00:05:00" });

    await wrapper.findAll("input")[1]?.setValue("6");
    await apply();

    expect(sent()).toEqual(["00:06:00"]);
  });

  // An own blueprint waits for the value: `null` stands there, and "Übernehmen" did nothing with what
  // the window starts with (Session 114, finding 2)
  it.each([
    ["a duration", { type: "duration" } as ValueEditor],
    ["an offset", OFFSET],
  ])("%s a blueprint waits for: applies what it starts with", async (_name, editor) => {
    const asked = setup({ editor, value: null, isAsked: true, isRemovable: false });
    await asked.apply();
    expect(asked.sent()).toHaveLength(1);
    expect(asked.sent()[0]).not.toBeNull();

    const own = setup({ editor, value: null, isRemovable: false });
    await own.apply();
    expect(own.sent()).toEqual([]);
  });

  it("applies a duration of zero that is not set yet", async () => {
    const { apply, sent } = setup({ editor: { type: "duration" }, value: undefined });

    await apply();

    expect(sent()).toEqual([{ hours: 0, minutes: 0, seconds: 0 }]);
  });

  it("starts with what HA takes, and leaves the field alone when nothing was changed", async () => {
    const options = { value: undefined, fallback: "00:05:00", isRemovable: false };
    const same = setup({ ...options, editor: { type: "duration" } });

    expect(same.fields()).toEqual([0, 5, 0]);
    await same.apply();
    expect(same.sent()).toEqual([]);
    expect(same.isClosed()).toBe(true);

    const other = setup({ ...options, editor: { type: "duration" } });
    await other.setField(1, "6");
    await other.apply();
    expect(other.sent()).toEqual([{ hours: 0, minutes: 6, seconds: 0 }]);
  });

  it("shows the option HA takes as chosen; choosing it again changes nothing", async () => {
    const { wrapper, sent, isClosed } = setup({
      editor: { ...WEEKDAYS, isMultiple: false },
      value: undefined,
      fallback: "tue",
      isRemovable: false,
    });
    const item = (name: string) =>
      wrapper.findAll(".choice-list__item").find((option) => option.text() === name);

    expect(item("tue")?.attributes("aria-selected")).toBe("true");
    await item("tue")?.trigger("click");
    expect(sent()).toEqual([]);
    expect(isClosed()).toBe(true);

    await item("wed")?.trigger("click");
    expect(sent()).toEqual(["wed"]);
  });

  it("changes nothing about an offset nobody touched, however it is written", async () => {
    for (const value of ["-00:30:00", { minutes: -30 }, -1800, { days: 1 }, NO_OFFSET]) {
      const { apply, sent, isClosed } = setup({ editor: OFFSET, value });

      await apply();

      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    }
  });

  it("turns before into after and back, in the form the offset had", async () => {
    const before = setup({ editor: OFFSET, value: "-00:30:00" });
    expect(before.chosen()).toBe("flow.offset.before");
    expect(before.fields()).toEqual([0, 0, 30, 0]);
    await before.choose("flow.offset.after");
    await before.apply();
    expect(before.sent()).toEqual(["00:30:00"]);

    const more = setup({ editor: OFFSET, value: { minutes: -30 } });
    await more.setField(1, "1");
    await more.apply();
    expect(more.sent()).toEqual([{ days: 0, hours: -1, minutes: -30, seconds: 0 }]);

    const days = setup({ editor: OFFSET, value: { hours: 26 } });
    expect(days.chosen()).toBe("flow.offset.after");
    expect(days.fields()).toEqual([1, 2, 0, 0]);
  });

  it("takes an offset away, and gives one to a field at HA's default", async () => {
    const none = setup({ editor: OFFSET, value: "-00:30:00" });
    await none.choose("flow.offset.none");
    const inputs = none.wrapper.findAll(".chip-editor__duration input");
    expect(inputs.every((input) => input.attributes("disabled") !== undefined)).toBe(true);
    await none.apply();
    expect(none.sent()).toEqual(["00:00:00"]);

    const unset = { editor: OFFSET, value: undefined, fallback: NO_OFFSET, isRemovable: false };
    const same = setup(unset);
    expect(same.chosen()).toBe("flow.offset.none");
    await same.apply();
    expect(same.sent()).toEqual([]);

    const given = setup(unset);
    await given.choose("flow.offset.before");
    await given.setField(2, "30");
    await given.apply();
    expect(given.sent()).toEqual([{ days: 0, hours: 0, minutes: -30, seconds: 0 }]);
  });

  it("starts with before for an offset that is added", () => {
    const { chosen, fields } = setup({ editor: { type: "duration", sign: "offset" } });

    expect(chosen()).toBe("flow.offset.before");
    expect(fields()).toEqual([0, 0, 0]);
  });

  it("takes plus and minus where a value may be negative", async () => {
    const editor: ValueEditor = { type: "duration", sign: "signed" };
    const minus = setup({ editor, value: 60 });
    expect(minus.chosen()).toBe("+");
    await minus.choose("−");
    await minus.apply();
    expect(minus.sent()).toEqual([-60]);

    const plus = setup({ editor, value: "-00:01:00" });
    expect(plus.chosen()).toBe("−");
    await plus.choose("+");
    await plus.apply();
    expect(plus.sent()).toEqual(["00:01:00"]);
  });

  it("has a field for milliseconds where HA's editor has one", async () => {
    const { fields, setField, apply, sent } = setup({ editor: FINE, value: { seconds: 1.5 } });

    expect(fields()).toEqual([0, 0, 1, 500]);
    await setField(3, "250");
    await apply();
    expect(sent()).toEqual([{ hours: 0, minutes: 0, seconds: 1, milliseconds: 250 }]);
  });

  it("writes an offset as text where HA's editor takes nothing else", async () => {
    const editor: ValueEditor = { type: "duration", sign: "offset", isText: true };
    const { setField, apply, sent } = setup({ editor, value: undefined });

    await setField(1, "5");
    await apply();
    expect(sent()).toEqual(["-00:05:00"]);
  });

  describe("several values", () => {
    it('keeps `all` as the text `all` when it is applied untouched, never as ["all"]', async () => {
      const { apply, sent, isClosed } = setup({
        editor: { type: "entity", domains: ["light"], isMultiple: true },
        value: "all",
      });
      await apply();
      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    });

    it("writes the one entity picked and unpicked again as nothing left, not as `all`", async () => {
      const { wrapper, apply, sent } = setup({
        editor: { type: "entity", domains: ["light"], isMultiple: true },
        value: "all",
      });
      const picker = wrapper.getComponent(EntityPicker);
      picker.vm.$emit("pick", "light.kitchen");
      picker.vm.$emit("pick", "light.kitchen");
      await apply();
      expect(sent()).toEqual([undefined]);
    });

    it("lets an entity chosen next to `all` take its place, as HA reads `all` only alone", async () => {
      const { wrapper, apply, sent } = setup({
        editor: { type: "entity", domains: ["light"], isMultiple: true },
        value: "all",
      });
      wrapper.getComponent(EntityPicker).vm.$emit("pick", "light.kitchen");
      await apply();
      expect(sent()).toEqual(["light.kitchen"]);
    });

    it("adds suggested ones and keeps a single one what it was", async () => {
      const more = setup({ editor: STATES, value: "on" });
      expect(more.values()).toEqual(["on"]);
      await more.suggest("off");
      expect(more.values()).toEqual(["on", "off"]);
      await more.apply();
      expect(more.sent()).toEqual([["on", "off"]]);

      for (const [value, result] of [
        ["on", "off"],
        [["on"], ["off"]],
      ]) {
        const other = setup({ editor: STATES, value });
        await other.suggest("off");
        await other.removeValue("on");
        await other.apply();
        expect(other.sent()).toEqual([result]);
      }
    });

    it("has words for states, but not for the IDs of triggers", () => {
      const ids = setup({ editor: { type: "values", suggestions: ["on"] }, value: "on" });
      expect(ids.values()).toEqual(["on"]);
      expect(ids.suggestions()).toEqual(["on"]);

      const states = setup({ editor: DOOR, value: ["on", "unavailable", "halb_offen"] });
      expect(states.values()).toEqual(["Geöffnet", "nicht erreichbar", "halb_offen"]);
      expect(states.suggestions()).toEqual(["Geöffnet", "Geschlossen"]);
      // The state itself is there for those who know it
      const [first] = states.wrapper.findAll(".chip-editor__suggestion");
      expect(first?.attributes("title")).toBe("on");
    });

    it("writes HA's states, whether their words are clicked or typed", async () => {
      const clicked = setup({ editor: DOOR, value: "on" });
      await clicked.suggest("Geschlossen");
      await clicked.apply();
      expect(clicked.sent()).toEqual([["on", "off"]]);

      for (const [typed, state] of [
        ["geschlossen", "off"],
        ["off", "off"],
        [" Nicht erreichbar ", "unavailable"],
        ["halb_offen", "halb_offen"],
      ] as const) {
        const { typeValue, enterValue, apply, sent } = setup({ editor: DOOR, value: ["on"] });
        await typeValue(typed);
        await enterValue();
        await apply();
        expect(sent()).toEqual([["on", state]]);
      }

      const ids = setup({ editor: STATES, value: "on" });
      await ids.typeValue("Geschlossen");
      await ids.apply();
      expect(ids.sent()).toEqual([["on", "Geschlossen"]]);
    });

    it("takes a word for a state only where it cannot be one itself", async () => {
      const states = (entityId: string, attribute?: string): ValueEditor => ({
        type: "values",
        stateOf: { entityIds: [entityId], attribute },
      });

      for (const [editor, typed, value] of [
        // The state of a sensor can be any text
        [states("sensor.text"), "Aus", "Aus"],
        // So can the value of an attribute, but what the device lists is clear
        [states("climate.bad", "fan_mode"), "hoch", "high"],
        [states("climate.bad", "fan_mode"), "Auto", "Auto"],
        [states("climate.bad", "fan_mode"), "Niedrig", "Niedrig"],
        // HA's modes are what they are, offered or not
        [states("climate.gibt_es_nicht"), "Kühlbetrieb", "cool"],
      ] as const) {
        const { typeValue, apply, sent } = setup({ editor, value: ["x"] });
        await typeValue(typed);
        await apply();
        expect(sent()).toEqual([["x", value]]);
      }
    });

    describe("that are the attribute of an entity", () => {
      const answer = { "climate.bad": ["hvac_modes", "temperature", "fan_mode", "eigenes"] };

      it("are chosen from those it has, by HA's names", async () => {
        vi.mocked(fetchAttributes).mockResolvedValue(answer);
        const { values, suggestions, suggest, sent } = setup({
          editor: ATTRIBUTE,
          value: "fan_mode",
        });
        await flushPromises();

        expect(fetchAttributes).toHaveBeenCalledWith(["climate.bad"]);
        expect(values()).toEqual(["Lüftermodus"]);
        expect(suggestions()).toEqual(["Eigenes", "Lüftermodus", "Soll-Temperatur"]);
        await suggest("Soll-Temperatur");
        expect(sent()).toEqual(["temperature"]);
      });

      it("are understood by name where they are offered, and taken as typed otherwise", async () => {
        vi.mocked(fetchAttributes).mockResolvedValue(answer);

        for (const [typed, attribute] of [
          ["soll-temperatur", "temperature"],
          ["temperature", "temperature"],
          ["hvac_modes", "hvac_modes"],
          ["Irgendwas", "Irgendwas"],
        ] as const) {
          const { typeValue, enterValue, sent } = setup({ editor: ATTRIBUTE, value: "fan_mode" });
          await flushPromises();
          await typeValue(typed);
          await enterValue();
          expect(sent()).toEqual([attribute]);
        }
      });

      it("can still be typed when HA does not answer", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        vi.mocked(fetchAttributes).mockRejectedValue(new Error("weg"));
        const { suggestions, typeValue, enterValue, sent } = setup({ editor: ATTRIBUTE });
        await flushPromises();

        expect(suggestions()).toEqual([]);
        await typeValue("temperature");
        await enterValue();
        expect(sent()).toEqual(["temperature"]);
      });
    });

    describe("of which a field takes exactly one", () => {
      it("takes a suggested one at once", async () => {
        const { values, suggestions, suggest, sent, isClosed } = setup({
          editor: MODE,
          value: "heat",
        });

        expect(values()).toEqual(["Heizbetrieb"]);
        expect(suggestions()).toEqual(["Aus", "Heizbetrieb", "Kühlbetrieb"]);
        await suggest("Kühlbetrieb");
        expect(sent()).toEqual(["cool"]);
        expect(isClosed()).toBe(false);
      });

      it("leaves the value alone when the same one is chosen again", async () => {
        const { suggest, sent, isClosed } = setup({ editor: MODE, value: "heat" });

        await suggest("Heizbetrieb");
        expect(sent()).toEqual([]);
        expect(isClosed()).toBe(true);
      });

      it("offers the options only where every target lists them", () => {
        const known = setup({ editor: MODE, value: "heat" });
        expect(known.wrapper.find(".values-editor__new").exists()).toBe(false);
        expect(known.wrapper.get(".chip-editor__subtitle").text()).toBe("flow.edit.options");
        // Nothing to apply, and the chosen one is not taken away here
        expect(known.wrapper.find(".btn--primary").exists()).toBe(false);
        expect(known.wrapper.find(".values-editor__item .mdi-close").exists()).toBe(false);

        const open = setup({ editor: OPEN_MODE, value: "heat" });
        expect(open.wrapper.find(".values-editor__new").exists()).toBe(true);
        expect(open.wrapper.get(".chip-editor__subtitle").text()).toBe("flow.edit.suggestions");
      });

      it("says which target lacks the value, and lets an option take its place", async () => {
        const { wrapper, suggest, sent } = setup({ editor: MODE, value: "dry" });

        expect(wrapper.get("[data-state-note]").text()).toContain("flow.optionMissing");
        expect(wrapper.get("[data-state-note]").classes()).toContain("state-word-note--warning");
        await suggest("Aus");
        expect(sent()).toEqual(["off"]);
      });

      it("takes a typed one with Enter, instead of the one before", async () => {
        const options = { editor: OPEN_MODE, value: "heat" };
        const { wrapper, typeValue, enterValue, sent } = setup(options);

        // Nothing is added to it
        expect(wrapper.find(".values-editor__new .btn").exists()).toBe(false);
        expect(wrapper.get(".values-editor__new input").attributes("placeholder")).toBe(
          "flow.edit.otherValue",
        );
        await typeValue("kühlbetrieb");
        await enterValue();
        expect(sent()).toEqual(["cool"]);
      });

      it("removes an optional one and keeps a required one", async () => {
        const optional = setup({ editor: OPEN_MODE, value: "heat" });
        await optional.removeValue("Heizbetrieb");
        await optional.apply();
        expect(optional.sent()).toEqual([undefined]);

        const required = setup({ editor: OPEN_MODE, value: "heat", isRemovable: false });
        await required.removeValue("Heizbetrieb");
        await required.apply();
        expect(required.sent()).toEqual([]);
      });
    });

    it("shows no empty one, and leaves it alone unless something is chosen", async () => {
      const untouched = setup({ editor: STATES, value: ["", "on"] });
      expect(untouched.values()).toEqual(["on"]);
      await untouched.apply();
      expect(untouched.sent()).toEqual([]);

      const empty = setup({ editor: STATES, value: "" });
      expect(empty.values()).toEqual([]);
      await empty.suggest("off");
      await empty.apply();
      expect(empty.sent()).toEqual(["off"]);
    });

    it("takes typed ones, also without pressing 'add'", async () => {
      const { values, typeValue, enterValue, apply, sent } = setup({ editor: STATES, value: "on" });

      await typeValue("dimmed");
      await enterValue();
      expect(values()).toEqual(["on", "dimmed"]);
      await typeValue("x");
      await apply();
      expect(sent()).toEqual([["on", "dimmed", "x"]]);
    });

    it("applies with Enter once there is nothing left to add", async () => {
      const { suggest, enterValue, sent } = setup({ editor: STATES, value: "on" });

      await suggest("off");
      await enterValue();
      expect(sent()).toEqual([["on", "off"]]);
    });

    it("takes a typed number among numbers as a number", async () => {
      const { typeValue, apply, sent } = setup({ editor: STATES, value: [5] });

      await typeValue("6");
      await apply();
      expect(sent()).toEqual([[5, 6]]);
    });

    it("knows HA's 'any state', which excludes all others", async () => {
      const editor: ValueEditor = { ...STATES, hasAny: true };
      const any = setup({ editor, value: "on" });
      const button = () => any.wrapper.get(".values-editor__any");

      expect(button().attributes("aria-pressed")).toBe("false");
      await button().trigger("click");
      expect(button().attributes("aria-pressed")).toBe("true");
      expect(any.values()).toEqual([]);
      await any.apply();
      expect(any.sent()).toEqual([null]);

      const one = setup({ editor, value: null });
      expect(one.wrapper.get(".values-editor__any").attributes("aria-pressed")).toBe("true");
      await one.suggest("off");
      await one.apply();
      expect(one.sent()).toEqual(["off"]);

      expect(
        setup({ editor: STATES, value: "on" }).wrapper.find(".values-editor__any").exists(),
      ).toBe(false);
    });

    it("removes an optional one that was emptied and keeps a required one", async () => {
      const optional = setup({ editor: STATES, value: ["on"] });
      await optional.removeValue("on");
      await optional.apply();
      expect(optional.sent()).toEqual([undefined]);

      const required = setup({ editor: STATES, value: "on", isRemovable: false });
      await required.removeValue("on");
      await required.apply();
      expect(required.sent()).toEqual([]);
      expect(required.isClosed()).toBe(true);
    });

    it("that went off and on again changed nothing", async () => {
      const { suggest, apply, sent, isClosed } = setup({ editor: STATES, value: ["on", "off"] });

      await suggest("on");
      await suggest("on");
      await apply();
      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    });
  });

  describe("several rows", () => {
    it("hold one time as before", async () => {
      const { rows, setRow, apply, sent, wrapper } = setup({
        editor: TIMES,
        value: "07:00:00",
        isRemovable: false,
      });

      expect(rows()).toEqual(["07:00:00"]);
      // Nothing to take away while there is only one
      expect(wrapper.find(".rows-editor__remove").exists()).toBe(false);
      await setRow(0, "08:30");
      await apply();
      expect(sent()).toEqual(["08:30:00"]);
    });

    it("take more times, and leave the others as they are written", async () => {
      const { rows, addRow, setRow, apply, sent } = setup({ editor: TIMES, value: "07:00" });

      await addRow();
      expect(rows()).toEqual(["07:00", ""]);
      await setRow(1, "08:30");
      await apply();
      expect(sent()).toEqual([["07:00", "08:30:00"]]);
    });

    it("can go again; a list stays a list", async () => {
      const { removeRow, apply, sent } = setup({ editor: TIMES, value: ["07:00", "08:00"] });

      await removeRow(0);
      await apply();
      expect(sent()).toEqual([["08:00"]]);
    });

    it("show a helper by its name and keep it", async () => {
      const value = ["07:00", "input_datetime.wecker"];
      const { rows, setRow, apply, sent } = setup({ editor: TIMES, value });

      expect(rows()).toEqual(["07:00", "Wecker"]);
      await setRow(0, "07:15");
      await apply();
      expect(sent()).toEqual([["07:15:00", "input_datetime.wecker"]]);
    });

    it("take texts as they are, and leave out what is empty", async () => {
      const { addRow, setRow, apply, sent } = setup({ editor: EVENTS, value: "a" });

      await addRow();
      await setRow(1, "b");
      await addRow();
      await apply();
      expect(sent()).toEqual([["a", "b"]]);
    });

    it("keep a number a number and yes/no yes/no", async () => {
      for (const [value, text, result] of [
        [5, "6", 6],
        [[1, 2], "3", [3, 2]],
        [true, "false", false],
        ["5", "6", "6"],
      ] as const) {
        const { setRow, apply, sent } = setup({ editor: EVENTS, value });

        await setRow(0, text);
        await apply();
        expect(sent()).toEqual([result]);
      }
    });

    it("keep a required value that was emptied", async () => {
      const { setRow, apply, sent, isClosed } = setup({
        editor: EVENTS,
        value: "a",
        isRemovable: false,
      });

      await setRow(0, "");
      await apply();
      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    });
  });

  describe("sentences", () => {
    it("are not applied with punctuation, and say why", async () => {
      const { setRow, apply, sent, isClosed, wrapper } = setup({
        editor: SENTENCES,
        value: "licht an",
      });
      const problem = () => wrapper.get(".rows-editor__problem").text();

      expect(problem()).toBe("");
      await setRow(0, "licht an!");
      expect(problem()).toBe("flow.edit.noPunctuation");
      expect(wrapper.get<HTMLButtonElement>(".btn--primary").element.disabled).toBe(true);
      // Enter in the field is no way around it
      await wrapper.get(".rows-editor__row input").trigger("keydown.enter");
      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(false);

      await setRow(0, "licht aus");
      expect(problem()).toBe("");
      await apply();
      expect(sent()).toEqual(["licht aus"]);
    });

    it("are the only rows with that rule", async () => {
      const { setRow, apply, sent, wrapper } = setup({ editor: EVENTS, value: "a" });

      await setRow(0, "b.");
      await apply();
      expect(sent()).toEqual(["b."]);
      expect(wrapper.find(".rows-editor__problem").exists()).toBe(false);
    });
  });

  describe("values that are IDs with names", () => {
    it("show the names, and write the IDs, picked or typed", async () => {
      const picked = setup({ editor: TAGS, value: "tag-1" });

      expect(picked.values()).toEqual(["Küchentür"]);
      expect(picked.suggestions()).toEqual(["Küchentür", "Schreibtisch"]);
      await picked.suggest("Schreibtisch");
      await picked.apply();
      expect(picked.sent()).toEqual([["tag-1", "tag-2"]]);

      const typed = setup({ editor: TAGS, value: undefined });
      await typed.typeValue("schreibtisch");
      await typed.apply();
      expect(typed.sent()).toEqual(["tag-2"]);
    });

    it("take an ID nobody has a name for", async () => {
      const { typeValue, apply, sent } = setup({ editor: TAGS, value: undefined });

      await typeValue("04-A2-2F");
      await apply();
      expect(sent()).toEqual(["04-A2-2F"]);
    });
  });

  describe("ways to give a value", () => {
    const IS: EditVariant = { key: "is", label: "Ist", editor: STATES, path: ["to"] };
    const IS_NOT: EditVariant = {
      key: "isNot",
      label: "Ist nicht",
      editor: STATES,
      path: ["not_to"],
    };
    const states = { path: ["to"], editor: STATES, variant: "is", variants: [IS, IS_NOT] };
    const PICKER: ValueEditor = { type: "entity", domains: ["sensor"], isMultiple: false };
    const NUMBER: EditVariant = {
      key: "number",
      label: "Feste Zahl",
      editor: { type: "number" },
      path: ["above"],
    };
    const limit = {
      path: ["above"],
      editor: NUMBER.editor,
      variant: "number",
      variants: [NUMBER, { ...NUMBER, key: "entity", label: "Wert einer Entität", editor: PICKER }],
    };

    it("keep the states when 'is' becomes 'is not', and say where they go", async () => {
      const { chosen, choose, values, apply, sentTo } = setup({ ...states, value: ["on"] });

      expect(chosen()).toBe("Ist");
      await choose("Ist nicht");
      expect(values()).toEqual(["on"]);
      await apply();
      expect(sentTo()).toEqual([[["on"], ["not_to"]]]);
    });

    it("change nothing when the choice went there and back", async () => {
      const { choose, apply, sent, isClosed } = setup({ ...states, value: ["on"] });

      await choose("Ist nicht");
      await choose("Ist");
      await apply();
      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    });

    it("show the field each of them needs", async () => {
      const { wrapper, choose, sentTo } = setup({ ...limit, value: 5 });

      expect(wrapper.find(".chip-editor__row input").exists()).toBe(true);
      await choose("Wert einer Entität");
      expect(wrapper.find(".chip-editor__row input").exists()).toBe(false);
      const picker = wrapper.getComponent(EntityPicker);
      // The number is no entity that is missing
      expect(picker.props("selected")).toEqual([]);
      picker.vm.$emit("pick", "sensor.grenze");
      expect(sentTo()).toEqual([["sensor.grenze", ["above"]]]);
    });

    it("start empty in the other direction, and leave the value alone then", async () => {
      const entity = { ...limit, editor: PICKER, variant: "entity", value: "sensor.grenze" };
      const { wrapper, choose, apply, input, sent } = setup({ ...entity, isRemovable: false });

      expect(wrapper.getComponent(EntityPicker).props("selected")).toEqual(["sensor.grenze"]);
      await choose("Feste Zahl");
      expect((input().element as HTMLInputElement).value).toBe("");
      await apply();
      expect(sent()).toEqual([]);

      // Not even an optional one goes: nothing was given in the new way
      const optional = setup(entity);
      await optional.choose("Feste Zahl");
      await optional.apply();
      expect(optional.sent()).toEqual([]);
      expect(optional.isClosed()).toBe(true);

      const other = setup(entity);
      await other.choose("Feste Zahl");
      await other.input().setValue("21.5");
      await other.apply();
      expect(other.sent()).toEqual([21.5]);
    });

    it("have the room of the largest from the start, so nothing jumps", () => {
      const classes = (options: SetupOptions) =>
        setup(options).wrapper.get(".chip-editor").classes();

      expect(classes({ ...limit, value: 5 })).toContain("chip-editor--wide");
      expect(classes({ ...states, value: "on" })).not.toContain("chip-editor--wide");
    });
  });

  it("keeps the order of a list whose entries went off and on again", async () => {
    const { wrapper, apply, sent, isClosed } = setup({ editor: WEEKDAYS, value: ["mon", "wed"] });
    const item = (name: string) =>
      wrapper.findAll(".choice-list__item").find((option) => option.text() === name);

    await item("mon")?.trigger("click");
    await item("mon")?.trigger("click");
    await apply();

    expect(sent()).toEqual([]);
    expect(isClosed()).toBe(true);
  });

  it("only closes when the chosen option is chosen again", async () => {
    const { wrapper, sent, isClosed } = setup({
      editor: { ...WEEKDAYS, isMultiple: false },
      value: "tue",
    });
    const item = (name: string) =>
      wrapper.findAll(".choice-list__item").find((option) => option.text() === name);

    await item("tue")?.trigger("click");
    expect(sent()).toEqual([]);
    expect(isClosed()).toBe(true);

    await item("wed")?.trigger("click");
    expect(sent()).toEqual(["wed"]);
  });

  it("removes an optional value that was emptied and keeps a required one", async () => {
    const optional = setup({ editor: TEXT, value: "x" });
    await optional.input().setValue("");
    await optional.apply();
    expect(optional.sent()).toEqual([undefined]);

    const required = setup({ editor: TEXT, value: "x", isRemovable: false });
    await required.input().setValue("");
    await required.apply();
    expect(required.sent()).toEqual([]);
    expect(required.isClosed()).toBe(true);
  });

  it("shows a given line above the buttons (a state in a blueprint, R36-6)", async () => {
    const { wrapper } = setup({ editor: STATES, value: "on" });
    expect(wrapper.find("[data-chip-note]").exists()).toBe(false);

    await wrapper.setProps({ note: "Ein Zustand wird keine Einstellung" });

    expect(wrapper.get("[data-chip-note]").text()).toBe("Ein Zustand wird keine Einstellung");
  });
});

describe("ChipEditorPopover: the unit beside a number", () => {
  it("writes a unit of time HA names in words in the app's short word", () => {
    // light.turn_on: HA says "seconds"; the test's messages give the key of the app's word
    const { wrapper } = setup({ editor: { type: "number", unit: "seconds" }, value: 30 });

    expect(wrapper.get(".chip-editor__unit").text()).toBe("flow.units.seconds");
  });

  it("leaves every other unit as HA names it", () => {
    const { wrapper } = setup({ editor: { type: "number", unit: "°C" }, value: 21 });

    expect(wrapper.get(".chip-editor__unit").text()).toBe("°C");
  });
});
