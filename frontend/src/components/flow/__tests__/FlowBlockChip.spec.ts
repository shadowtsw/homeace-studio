// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import en from "@/locales/en";
import type { FormulaLook } from "@/types/editor";

import FlowBlockChip from "../FlowBlockChip.vue";

function chipOf({
  look,
  text = "{{ states('input_number.soll') | float }}",
  locale = "de",
}: {
  look: FormulaLook;
  text?: string;
  locale?: string;
}) {
  return mount(FlowBlockChip, {
    props: { kind: "value", text, isEditable: true, formulaLook: look },
    global: { plugins: [createI18n({ legacy: false, locale, messages: { de, en } })] },
  });
}

const textOf = (wrapper: ReturnType<typeof chipOf>) => wrapper.text().replace(/\s+/g, " ");

describe("FlowBlockChip with a label", () => {
  // In a narrow block label and value share one line of text; the gap alone is not copied or read out
  it("keeps a space between label and value in the text", () => {
    const chip = mount(FlowBlockChip, {
      props: { kind: "value", label: "Übergang", text: "30 s" },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de, en } })] },
    });

    expect(chip.element.textContent).toContain("Übergang 30 s");
  });
});

describe("FlowBlockChip with a formula (0.17 #7)", () => {
  it("reads the value pattern as words, with the template on hover", () => {
    const chip = chipOf({ look: { kind: "value", name: "Solltemperatur", hasUnknown: false } });

    expect(textOf(chip)).toBe("Wert von Solltemperatur");
    expect(chip.get(".flow-block-chip").attributes("title")).toBe(
      "{{ states('input_number.soll') | float }}",
    );
    expect(chip.get(".flow-block-chip").classes()).not.toContain("flow-block-chip--gone");
  });

  it("puts the words where the language has them", () => {
    const look: FormulaLook = { kind: "off", name: "Fenster", hasUnknown: false };
    expect(textOf(chipOf({ look }))).toBe("Fenster ist aus");
    expect(textOf(chipOf({ look, locale: "en" }))).toBe("Fenster is off");
  });

  it("shows any other formula as written, and red with the reason for an unknown entity", () => {
    const text = "{{ is_state('binary_sensor.fenstr', 'off') and true }}";
    const chip = chipOf({ look: { kind: "formula", hasUnknown: true }, text });

    expect(chip.get(".flow-block-chip__code").text()).toBe(text);
    expect(chip.get(".flow-block-chip").classes()).toContain("flow-block-chip--gone");
    expect(chip.get(".flow-block-chip").attributes("title")).toBe(
      "Nennt eine Entität, die Home Assistant nicht hat.",
    );
  });
});

describe("FlowBlockChip: same name twice (0.17.3)", () => {
  const mountChip = (props: Record<string, unknown>) =>
    mount(FlowBlockChip, {
      props: { kind: "entity", text: "Thermostat Mitte Temperatur", ...props },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de, en } })] },
    });

  it("shows the ID small after the name, with a space between them in the text", () => {
    const chip = mountChip({ sameNameId: "sensor.mitte_temperatur_2" });

    expect(chip.get("[data-same-name-id]").text()).toBe("sensor.mitte_temperatur_2");
    expect(chip.get("[data-same-name-id]").classes()).toContain("mono");
    expect(chip.element.textContent).toContain(
      "Thermostat Mitte Temperatur sensor.mitte_temperatur_2",
    );
  });

  it("shows no ID for a name of its own", () => {
    expect(mountChip({}).find("[data-same-name-id]").exists()).toBe(false);
  });

  it("puts each ID of a list into the small chip of its name", () => {
    const chip = mountChip({
      text: "Flur, Thermostat Mitte Temperatur, Thermostat Mitte Temperatur",
      items: ["Flur", "Thermostat Mitte Temperatur", "Thermostat Mitte Temperatur"],
      itemIds: [null, "sensor.mitte_temperatur", "sensor.mitte_temperatur_2"],
    });
    const items = chip
      .findAll(".flow-block-chip__item")
      .map((item) => item.text().replace(/\s+/g, " "));

    expect(items).toEqual([
      "Flur",
      "Thermostat Mitte Temperatur sensor.mitte_temperatur",
      "Thermostat Mitte Temperatur sensor.mitte_temperatur_2",
    ]);
  });

  it("keeps the IDs at their names when a long list is folded and opened", async () => {
    const names = ["A", "B", "C", "D", "E", "Zwilling", "Zwilling"];
    const itemIds = [null, null, null, null, null, "light.zwilling", "light.zwilling_2"];
    const chip = mountChip({ text: names.join(", "), items: names, itemIds });

    expect(chip.findAll("[data-same-name-id]")).toHaveLength(0);
    await chip.get(".flow-block-chip__more").trigger("click");

    expect(chip.findAll("[data-same-name-id]").map((id) => id.text())).toEqual([
      "light.zwilling",
      "light.zwilling_2",
    ]);
  });

  it("names the entity of a formula read as words by its ID too", () => {
    const chip = mount(FlowBlockChip, {
      props: {
        kind: "value",
        text: "{{ states('sensor.mitte_temperatur_2') | float }}",
        formulaLook: {
          kind: "value",
          name: "Thermostat Mitte Temperatur",
          hasUnknown: false,
          sameNameId: "sensor.mitte_temperatur_2",
        },
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de, en } })] },
    });

    expect(chip.get(".flow-block-chip__ref [data-same-name-id]").text()).toBe(
      "sensor.mitte_temperatur_2",
    );
    expect(chip.element.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Wert von Thermostat Mitte Temperatur sensor.mitte_temperatur_2",
    );
  });
});
