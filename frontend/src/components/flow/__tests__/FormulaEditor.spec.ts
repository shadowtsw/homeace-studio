// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { renderTemplate } from "@/services/templatesService";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { FormulaVariables } from "@/types/flowChips";

import FormulaEditor from "../FormulaEditor.vue";

vi.mock("@/services/templatesService", () => ({ renderTemplate: vi.fn<typeof renderTemplate>() }));

const inserted: string[] = [];

/** The editor as a plain field with `insertAtCursor`: these tests are about the window. */
const PlainEditor = defineComponent({
  props: { modelValue: { type: String, required: true } },
  emits: ["update:modelValue"],
  setup(props, { expose }) {
    expose({ insertAtCursor: (text: string) => inserted.push(text), focus: () => undefined });
    return () => h("textarea", { value: props.modelValue });
  },
});

/** Picking is the app's EntityPicker; here a button per entity. */
const PickStub = defineComponent({
  props: { label: { type: String, required: true } },
  emits: ["pick"],
  setup(props, { emit }) {
    return () =>
      h("div", { class: "pick-stub" }, [
        h("span", { class: "pick-label" }, props.label),
        h("button", { class: "pick-temp", onClick: () => emit("pick", "sensor.buero") }),
        h("button", { class: "pick-window", onClick: () => emit("pick", "binary_sensor.fenster") }),
        h("button", { class: "pick-person", onClick: () => emit("pick", "person.tim") }),
      ]);
  },
});

const entity = (entityId: string, name: string, state: string, unit: string | null = null) =>
  ({ entityId, name, state, unit, domain: entityId.split(".")[0] }) as EntityOption;

/** One line of the result box as it reads (spaces as the page shows them). */
const lineOf = (wrapper: { get: (selector: string) => { text: () => string } }, name: string) =>
  wrapper.get(`[data-formula-${name}]`).text().replace(/\s+/g, " ");

function setup(
  modelValue: string,
  variables?: FormulaVariables,
  isSent = false,
  isNumberOnly = false,
) {
  const lookups = useLookupsStore();
  lookups.entities = [
    entity("sensor.buero", "Büro Temperatur", "21.8", "°C"),
    entity("binary_sensor.fenster", "Fenster Arbeitszimmer", "off"),
    entity("person.tim", "Tim", "home"),
  ];
  const wrapper = mount(FormulaEditor, {
    props: {
      modelValue,
      isTechnicalDetailsVisible: false,
      use: { variables, isSent, isNumberOnly },
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { CodeEditor: PlainEditor, EntityPickButton: PickStub },
    },
  });
  const sent = () => wrapper.emitted("update:modelValue")?.map(([text]) => text) ?? [];
  return { wrapper, sent };
}

describe("FormulaEditor (0.17 #7)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    inserted.length = 0;
    vi.mocked(renderTemplate).mockResolvedValue({
      result: 21.8,
      entities: ["sensor.buero"],
      watchesAll: false,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(renderTemplate).mockReset();
  });

  it("puts the chosen entity into an empty formula, with {{ }}", async () => {
    const { wrapper, sent } = setup("");
    const insert = wrapper.get("[data-formula-insert]");
    expect(insert.attributes("disabled")).toBeDefined();

    await wrapper.get(".pick-temp").trigger("click");
    expect(wrapper.get(".pick-label").text()).toBe("Büro Temperatur");
    await insert.trigger("click");

    expect(sent()).toEqual(["{{ states('sensor.buero') | float }}"]);
  });

  it("inserts at the cursor without {{ }} into a formula, by what the entity is", async () => {
    const { wrapper } = setup("{{ 1 + }}");

    await wrapper.get(".pick-window").trigger("click");
    await wrapper.get("[data-formula-insert]").trigger("click");
    await wrapper.get(".pick-person").trigger("click");
    await wrapper.get("[data-formula-insert]").trigger("click");

    expect(inserted).toEqual(["is_state('binary_sensor.fenster', 'on')", "states('person.tim')"]);
  });

  it("shows HA's result and what it watches, after the pause", async () => {
    const { wrapper } = setup("{{ states('sensor.buero') | float }}");
    expect(wrapper.get("[data-formula-result]").text()).toContain("wird berechnet");

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();

    expect(lineOf(wrapper, "state")).toBe("Ergebnis jetzt: 21,8");
    expect(lineOf(wrapper, "watched")).toBe("Beobachtet: Büro Temperatur");
  });

  it("shows HA's error in its own words", async () => {
    vi.mocked(renderTemplate).mockResolvedValue({ error: "TemplateSyntaxError: unexpected '}'" });
    const { wrapper } = setup("{{ 1 }");

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();

    expect(lineOf(wrapper, "state")).toBe(
      "Ergebnis jetzt: Fehler: TemplateSyntaxError: unexpected '}'",
    );
  });

  it("names an unknown entity and replaces it with the one meant, only on a click", async () => {
    const { wrapper, sent } = setup("{{ is_state('binary_sensor.fenstr', 'off') }}");

    const note = wrapper.get("[data-formula-unknown]");
    expect(note.text()).toContain("„binary_sensor.fenstr“ gibt es nicht in Home Assistant.");
    expect(note.text()).toContain("Meintest du Fenster Arbeitszimmer (binary_sensor.fenster)?");
    expect(sent()).toEqual([]);

    await wrapper.get("[data-formula-replace]").trigger("click");
    expect(sent()).toEqual(["{{ is_state('binary_sensor.fenster', 'off') }}"]);
  });
});

describe("FormulaEditor: an ingredient a trigger reads (0.17.3, Fund 84)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(renderTemplate).mockResolvedValue({ result: 1, entities: [], watchesAll: false });
  });
  afterEach(() => vi.mocked(renderTemplate).mockReset());

  const names = new Map([
    ["limit", "Grenze"],
    ["day", "Tag"],
  ]);
  const hint = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
    wrapper.find("[data-formula-fixed-only]");

  it("says before „Übernehmen“ that it takes only a fixed value then", async () => {
    const { wrapper } = setup("{{ states('sensor.temp') | float < limit }}", {
      names,
      isEarly: true,
    });

    expect(hint(wrapper).text()).toBe(
      "Ein Auslöser liest „Grenze“: Dafür geht dann nur ein fester Wert, kein Helfer und keine Formel.",
    );
    expect(hint(wrapper).classes()).not.toContain("is-hidden");

    await wrapper.setProps({ modelValue: "{{ limit > day }}" });
    expect(hint(wrapper).text()).toBe(
      "Ein Auslöser liest „Grenze“, „Tag“: Dafür gehen dann nur feste Werte, keine Helfer und keine Formeln.",
    );
  });

  it("keeps the line's room while the formula reads no ingredient, and says nothing outside triggers", async () => {
    const { wrapper } = setup("{{ states('sensor.temp') | float < 20 }}", {
      names,
      isEarly: true,
    });
    expect(hint(wrapper).classes()).toContain("is-hidden");

    const use = { variables: { names, isEarly: false } };
    await wrapper.setProps({ modelValue: "{{ limit > 3 }}", use });
    expect(hint(wrapper).exists()).toBe(false);
  });
});

describe("FormulaEditor: a thing of this home in a blueprint's formula (0.17.3, Fund 95)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(renderTemplate).mockResolvedValue({ result: 1, entities: [], watchesAll: false });
  });
  afterEach(() => vi.mocked(renderTemplate).mockReset());

  const line = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
    wrapper.find("[data-formula-fixed-thing]");

  it("says that every automation from the blueprint reads exactly that device", async () => {
    const variables = { names: new Map<string, string>(), isEarly: true };
    const { wrapper } = setup("{{ states('sensor.buero') | float > 20 }}", variables);

    expect(line(wrapper).text()).toBe(
      "„Büro Temperatur“ steht fest in der Formel: Jede Automation aus dieser Blueprint liest genau dieses Gerät. Für ein Gerät je Automation nimm eine Zutat.",
    );
    // Beside Fund 84's line, both in one room that keeps its size
    const notes = wrapper.get("[data-formula-notes]");
    expect(notes.find("[data-formula-fixed-only]").exists()).toBe(true);
    expect(notes.find("[data-formula-fixed-thing]").exists()).toBe(true);
    // A trigger's room holds both sentences (Session 140: both in full at 1600 px)
    expect(notes.classes()).toContain("formula-notes--tall");

    await wrapper.setProps({ modelValue: "{{ is_state('sun.sun', 'above_horizon') }}" });
    expect(line(wrapper).exists()).toBe(true);
    expect(line(wrapper).text()).toBe("");
  });

  it("says nothing in a plain automation", () => {
    const { wrapper } = setup("{{ states('sensor.buero') }}");

    expect(line(wrapper).exists()).toBe(false);
  });
});

describe("FormulaEditor: what an action does while an entity is out (0.18)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(renderTemplate).mockResolvedValue({ result: 1, entities: [], watchesAll: false });
  });
  afterEach(() => vi.mocked(renderTemplate).mockReset());

  const linesOf = (text: string, isSent = true, variables?: FormulaVariables) =>
    setup(text, variables, isSent)
      .wrapper.findAll("[data-formula-outage]")
      .map((line) => line.text());

  it("names the entity and what follows, before „Übernehmen“", () => {
    expect(linesOf("{{ states('sensor.buero') | float }}")).toEqual([
      "Fällt „Büro Temperatur“ aus, bricht der Durchlauf an diesem Schritt ab.",
    ]);
    expect(linesOf("{{ states('sensor.buero') | float(0) }}")).toEqual([
      "Fällt der Sensor aus, rechnet die Formel mit 0.",
    ]);
    expect(linesOf("{{ states('sensor.buero') }}")).toEqual([
      "Fällt „Büro Temperatur“ aus, wird das Wort „unavailable“ gesendet.",
    ]);
    expect(linesOf("{{ is_state('binary_sensor.fenster', 'on') }}")).toEqual([
      "Fällt „Fenster Arbeitszimmer“ aus, zählt es hier als nein.",
    ]);
  });

  it("says at a number field that HA stops there, not that the word is sent", () => {
    const { wrapper } = setup("{{ states('sensor.buero') }}", undefined, true, true);

    expect(wrapper.findAll("[data-formula-outage]").map((line) => line.text())).toEqual([
      "Fällt „Büro Temperatur“ aus, bricht der Durchlauf an diesem Schritt ab.",
    ]);
  });

  it("says that a formula a blueprint reads as a variable keeps the run from starting", async () => {
    const { wrapper } = setup("{{ states('sensor.buero') | float }}");
    await wrapper.setProps({ use: { isSent: true, isBeforeRun: true } });

    expect(wrapper.get("[data-formula-outage]").text()).toBe(
      "Fällt „Büro Temperatur“ aus, startet der Durchlauf gar nicht erst.",
    );
  });

  it("says nothing in a condition or a helper, where no action is sent", () => {
    expect(linesOf("{{ states('sensor.buero') | float }}", false)).toEqual([]);
  });

  it("keeps the room for its lines from the start, more in a blueprint", () => {
    const notes = (variables?: FormulaVariables) =>
      setup("", variables, true).wrapper.get("[data-formula-notes]").classes();

    expect(notes()).not.toContain("formula-notes--tall");
    expect(notes({ names: new Map(), isEarly: false })).toContain("formula-notes--tall");
  });
});
