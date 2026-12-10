// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { HelperType } from "@/constants/helpers";
import de from "@/locales/de";

import HelperSettingsFields from "../HelperSettingsFields.vue";

function show({ type, hasSections }: { type: HelperType; hasSections: boolean }) {
  return mount(HelperSettingsFields, {
    props: { type, modelValue: type === "input_select" ? { options: ["a"] } : {}, hasSections },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

const headings = (type: HelperType) =>
  show({ type, hasSections: true })
    .findAll("h3")
    .map((heading) => heading.text());

describe("HelperSettingsFields: sections in the settings tab (owner, 05.12.)", () => {
  it("names each section after what its fields are", () => {
    expect(headings("input_number")).toEqual(["Wertebereich", "Anzeige"]);
    expect(headings("input_text")).toEqual(["Länge", "Eingabe"]);
    expect(headings("input_select")).toEqual(["Auswahl"]);
    expect(headings("input_datetime")).toEqual(["Datum und Uhrzeit"]);
    expect(headings("counter")).toEqual(["Zählen", "Verhalten"]);
    expect(headings("timer")).toEqual(["Ablauf"]);
  });

  it("never repeats „Einstellungen“ as a heading", () => {
    const types: HelperType[] = [
      "input_number",
      "input_text",
      "input_select",
      "input_datetime",
      "counter",
      "timer",
    ];
    for (const type of types) expect(headings(type)).not.toContain("Einstellungen");
  });

  it("puts every field into a card of its section", () => {
    const wrapper = show({ type: "input_number", hasSections: true });
    const cards = wrapper.findAll(".helper-settings__section .form-section__card");

    expect(cards.map((card) => card.findAll(".helper-settings__field").length)).toEqual([3, 2]);
  });

  it("stays flat without sections (the dialog): no heading, every field there", () => {
    const wrapper = show({ type: "counter", hasSections: false });

    expect(wrapper.findAll("h3")).toHaveLength(0);
    expect(wrapper.findAll(".helper-settings__field")).toHaveLength(5);
    expect(wrapper.find(".helper-settings__section--flat").exists()).toBe(true);
  });

  it("a helper without fields says so, without an empty section", () => {
    const wrapper = show({ type: "input_boolean", hasSections: true });

    expect(wrapper.text()).toContain("Keine weiteren Einstellungen nötig.");
    expect(wrapper.findAll("section")).toHaveLength(0);
  });
});

describe("HelperSettingsFields: on/off as switches (docs/ui/layout.md → Edit fields)", () => {
  it("a date-time helper has two switches and no checkbox; a switch sets the value", async () => {
    const wrapper = show({ type: "input_datetime", hasSections: true });
    const switches = wrapper.findAll("[role=switch]");

    expect(wrapper.find("input[type=checkbox]").exists()).toBe(false);
    expect(switches).toHaveLength(2);
    await switches[1]!.trigger("click");
    expect(wrapper.props("modelValue")).toEqual({ hasTime: true });
  });
});
