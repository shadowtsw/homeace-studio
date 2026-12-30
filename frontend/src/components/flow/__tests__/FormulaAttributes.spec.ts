// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchEntityAttributes } from "@/services/editorService";
import { renderTemplate } from "@/services/templatesService";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { EntityAttribute } from "@/types/entityAttributes";
import type { FormulaUse } from "@/types/flowChips";

import FormulaEditor from "../FormulaEditor.vue";

vi.mock("@/services/templatesService", () => ({ renderTemplate: vi.fn<typeof renderTemplate>() }));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<object>()),
  fetchEntityAttributes: vi.fn<typeof fetchEntityAttributes>(),
}));

const PLAN = "schedule.plan";
const PIN = "input_text.pin";
const entity = (entityId: string, name: string, state: string) =>
  ({ entityId, name, state, unit: null, domain: entityId.split(".")[0] }) as EntityOption;

const inserted: string[] = [];
const PlainEditor = defineComponent({
  props: { modelValue: { type: String, required: true } },
  setup(props, { expose }) {
    expose({ insertAtCursor: (text: string) => inserted.push(text), focus: () => undefined });
    return () => h("textarea", { value: props.modelValue });
  },
});
const PickStub = defineComponent({
  emits: ["pick"],
  setup(_props, { emit }) {
    return () => [PLAN, PIN].map((id) => h("button", { id, onClick: () => emit("pick", id) }));
  },
});

function setup(
  modelValue = "",
  use: FormulaUse = { isSent: true },
  pin: Partial<EntityOption> = {},
) {
  const text = { ...entity(PIN, "PIN", "4711"), ...pin };
  useLookupsStore().entities = [entity(PLAN, "Lichtplan", "off"), text];
  const wrapper = mount(FormulaEditor, {
    props: { modelValue, isTechnicalDetailsVisible: false, use },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { CodeEditor: PlainEditor, EntityPickButton: PickStub },
    },
  });
  const pick = async (id: string) => {
    await wrapper.get(`[id="${id}"]`).trigger("click");
    await flushPromises();
  };
  const field = () => wrapper.get("[data-formula-attribute]");
  /** The rows of the open list: the name, then what stands grey beside it. */
  const rows = async () => {
    if (field().attributes("aria-expanded") !== "true") await field().trigger("click");
    return wrapper
      .findAll("[role=option]")
      .map((row) => row.findAll("span:not(.mdi)").map((part) => part.text()));
  };
  const choose = async (label: string) => {
    await rows();
    const row = wrapper.findAll("[role=option]").find((item) => item.text().startsWith(label));
    await row?.trigger("mousedown");
  };
  const sent = () => wrapper.emitted("update:modelValue")?.map(([text]) => text) ?? [];
  const insert = () => wrapper.get("[data-formula-insert]").trigger("click");
  return { wrapper, pick, field, rows, choose, insert, sent };
}

const answer = (attributes: EntityAttribute[]) =>
  vi.mocked(fetchEntityAttributes).mockResolvedValue({ entityId: PLAN, attributes });

describe("an attribute of the entity in the formula window (0.18, Fund 160)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    Element.prototype.scrollIntoView = () => undefined;
    inserted.length = 0;
    vi.mocked(renderTemplate).mockResolvedValue({ result: 1, entities: [], watchesAll: false });
    answer([
      { name: "helligkeit", value: null },
      { name: "elevation", value: 12.4 },
      { name: "ruhig", value: true },
      { name: "friendly_name", value: "Lichtplan" },
      { name: "modus", value: "arbeiten" },
    ]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(fetchEntityAttributes).mockReset();
  });

  it("offers the state first, then the attributes by name with their values", async () => {
    const { pick, field, rows } = setup();
    expect(field().attributes("disabled")).toBeDefined();

    await pick(PLAN);
    expect(field().text()).toBe("Zustand");
    expect(await rows()).toEqual([
      ["Zustand", "aus"],
      ["Elevation", "12,4"],
      ["Helligkeit", "gerade nicht da"],
      ["Modus", "arbeiten"],
      ["Ruhig", "ja"],
    ]);
  });

  it("puts the attribute into the formula, as a number only where HA takes nothing else", async () => {
    const text = setup();
    await text.pick(PLAN);
    await text.choose("Modus");
    await text.insert();
    expect(text.sent()).toEqual(["{{ state_attr('schedule.plan', 'modus') }}"]);

    const number = setup("{{ 1 + }}", { isNumberOnly: true });
    await number.pick(PLAN);
    await number.choose("Helligkeit");
    await number.insert();
    expect(inserted).toEqual(["state_attr('schedule.plan', 'helligkeit') | float"]);
  });

  it("starts with the state again for another entity", async () => {
    const { pick, field, rows, choose, insert, sent } = setup();
    await pick(PLAN);
    await choose("Modus");
    expect(field().text()).toBe("Modus");

    answer([]);
    await pick(PIN);
    expect(field().text()).toBe("Zustand");
    expect(await rows()).toEqual([["Zustand", "4711"]]);
    await insert();
    expect(sent()).toEqual(["{{ states('input_text.pin') }}"]);
  });

  it("says that a password helper's value is hidden, never what it is", async () => {
    answer([{ name: "min", value: 0 }]);
    const { wrapper, pick, rows, insert, sent } = setup(
      "",
      { isSent: true },
      { isStateHidden: true },
    );
    await pick(PIN);

    expect(await rows()).toEqual([
      ["Zustand", "verdeckt"],
      ["Min", "0"],
    ]);
    expect(wrapper.html()).not.toContain("4711");
    await insert();
    expect(sent()).toEqual(["{{ states('input_text.pin') }}"]);
  });

  it("tells two attributes with the same name apart by their keys", async () => {
    answer([
      { name: "modus", value: 1 },
      { name: "Modus", value: 2 },
    ]);
    const { pick, rows } = setup();
    await pick(PLAN);

    const names = (await rows()).map(([name]) => name);
    expect(names).toHaveLength(3);
    expect(names).toEqual(expect.arrayContaining(["Modus (modus)", "Modus (Modus)"]));
  });

  it("shows a name from outside as plain text and writes it so that it ends nothing", async () => {
    const name = "<b>x</b>' }} {{ y";
    answer([{ name, value: "<i>z</i>" }]);
    const { wrapper, pick, rows, choose, insert, sent } = setup();
    await pick(PLAN);

    expect((await rows())[1]).toEqual([name, "<i>z</i>"]);
    expect(wrapper.find("li b, li i").exists()).toBe(false);
    await choose("<b>");
    await insert();
    const [text] = sent() as string[];
    expect(text?.match(/\{\{|\}\}/g)).toEqual(["{{", "}}"]);
  });

  it("says when HA does not answer; the state still goes in", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchEntityAttributes).mockRejectedValue(new Error("offline"));
    const { wrapper, pick, rows } = setup();
    await pick(PLAN);

    expect(wrapper.get("[data-formula-attributes-failed]").text()).toBe(
      de.flow.formula.attribute.failed,
    );
    expect(await rows()).toHaveLength(1);
    error.mockRestore();
  });

  it("says while it loads, with the choice in place from the start (review 328, 9)", async () => {
    let answer!: (value: { entityId: string; attributes: EntityAttribute[] }) => void;
    vi.mocked(fetchEntityAttributes).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { wrapper, pick, field } = setup();
    expect(field().attributes("disabled")).toBeDefined();
    expect(field().text()).toBe(de.flow.formula.attribute.state);

    await pick(PLAN);
    expect(field().attributes("disabled")).toBeUndefined();
    expect(wrapper.get("[data-formula-attributes-loading]").text()).toBe(
      de.flow.formula.attribute.loading,
    );

    answer({ entityId: PLAN, attributes: [] });
    await flushPromises();
    expect(wrapper.find("[data-formula-attributes-loading]").exists()).toBe(false);
  });

  it("warns at every attribute, by its name as the choice shows it", () => {
    const line = (formula: string, use: FormulaUse) =>
      setup(formula, use).wrapper.get("[data-formula-outage]").text();

    expect(line("{{ state_attr('schedule.plan', 'modus') }}", { isSent: true })).toBe(
      "Hat „Lichtplan“ gerade kein „Modus“, bricht der Durchlauf an diesem Schritt ab.",
    );
    expect(line("Modus: {{ state_attr('schedule.plan', 'modus') }}", { isSent: true })).toBe(
      "Hat „Lichtplan“ gerade kein „Modus“, wird das Wort „None“ gesendet.",
    );
    expect(line("{{ state_attr('schedule.plan', 'x') | float(5) }}", { isSent: true })).toBe(
      "Hat „Lichtplan“ gerade kein „X“, rechnet die Formel mit 5.",
    );
  });
});
