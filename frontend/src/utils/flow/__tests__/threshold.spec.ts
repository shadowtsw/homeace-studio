import { describe, expect, it } from "vitest";

import type { EditorCatalog, EntityOption, Flow } from "@/types/editor";

import { blockTypes } from "../blockTypes";
import { entityFit } from "../entityBlocks";
import { needsThreshold, thresholdText, type ThresholdTexts } from "../threshold";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const threshold: ThresholdTexts = {
  one: ({ kind, value }) => `${kind === "above" ? "über" : "unter"} ${value}`,
  two: ({ kind, from, to }) =>
    kind === "between" ? `zwischen ${from} und ${to}` : `außerhalb von ${from} bis ${to}`,
  any: "jede Änderung",
};
const texts = {
  yes: "ja",
  no: "nein",
  locale: "de",
  percent: (value: string) => `${value} %`,
  behaviors: {},
  titles: {},
  labels: {},
  choices: {},
  variants: {},
  entity: "Entität",
  threshold,
} as unknown as FlowTexts;

const field = (overrides: object = {}) => ({
  name: "Schwelle",
  description: null,
  required: true,
  selector: { numeric_threshold: { mode: "crossed" } },
  ...overrides,
});
const entry = (fields: Record<string, ReturnType<typeof field>>) => ({
  name: "Temperatur überschreitet Schwelle",
  description: null,
  target: { entity: [{ domain: ["sensor"], device_class: ["temperature"] }] },
  fields,
});

/** HA 2026.12.2 has 52 such triggers and 29 such conditions, all of them with a required threshold. */
const catalog: EditorCatalog = {
  triggers: {
    "temperature.crossed_threshold": entry({ threshold: field() }),
    "motion.detected": { ...entry({}), name: "Bewegung erkannt" },
  },
  conditions: {
    "humidity.is_value": { ...entry({ threshold: field() }), name: "Luftfeuchtigkeit ist" },
  },
  actions: {},
};

const names = { "sensor.aussen": "Außen", "input_number.grenze": "Grenze" };
const read = (value: unknown) => thresholdText({ value, entityNames: names, texts });

const blockWith = (options: object | undefined) => {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config: {
      triggers: [
        {
          trigger: "temperature.crossed_threshold",
          target: { entity_id: "sensor.aussen" },
          ...(options ? { options } : {}),
        },
      ],
    },
    entityNames: names,
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog, texts }).triggers[0];
};

describe("types that need a threshold (0.17.0, G7)", () => {
  it("only a required one without a default locks the type", () => {
    expect(needsThreshold(entry({ threshold: field() }))).toBe(true);
    expect(needsThreshold(entry({ threshold: field({ required: false }) }))).toBe(false);
    expect(needsThreshold(entry({ threshold: field({ default: { type: "any" } }) }))).toBe(false);
    expect(needsThreshold(entry({ limit: field({ selector: { number: {} } }) }))).toBe(false);
  });

  it("are in the list with their lock, the others without", () => {
    const locks = (section: "trigger" | "condition") =>
      blockTypes({ section, catalog, titles: {} })
        .filter((type) => !type.isClassic)
        .map(({ key, lock }) => [key, lock]);

    expect(locks("trigger")).toEqual([
      ["motion.detected", undefined],
      ["temperature.crossed_threshold", "threshold"],
    ]);
    expect(locks("condition")).toEqual([["humidity.is_value", "threshold"]]);
  });

  it("no dragged entity becomes such a block", () => {
    const sensor = {
      entityId: "sensor.aussen",
      name: "Außen",
      domain: "sensor",
      state: "21",
      deviceClass: "temperature",
      unit: "°C",
      options: null,
      isDisabled: false,
    } as unknown as EntityOption;
    for (const section of ["trigger", "condition"] as const) {
      const fit = entityFit({ entity: sensor, section, catalog });
      const kinds = "choices" in fit ? fit.choices.map(({ item }) => item[section]) : [];

      expect(kinds.length).toBeGreaterThan(0);
      for (const kind of kinds) expect(catalog[`${section}s`]).not.toHaveProperty(String(kind));
    }
  });
});

describe("a threshold in the flow (0.17.0, G7)", () => {
  it.each([
    [{ type: "above", value: { number: 20, unit_of_measurement: "°C" } }, "über 20 °C"],
    [{ type: "below", value: { number: 45.5, unit_of_measurement: "%" } }, "unter 45,5 %"],
    [{ type: "above", value: { number: 3, unit_of_measurement: null } }, "über 3"],
    [{ type: "above", value: { entity: "input_number.grenze" } }, "über Grenze"],
    [
      { type: "below", value: { active_choice: "number", number: 5, entity: "sensor.aussen" } },
      "unter 5",
    ],
    [
      { type: "between", value_min: { number: 5 }, value_max: { entity: "input_number.grenze" } },
      "zwischen 5 und Grenze",
    ],
    [
      { type: "outside", value_min: { number: 5 }, value_max: { number: 9 } },
      "außerhalb von 5 bis 9",
    ],
    [{ type: "any" }, "jede Änderung"],
  ])("reads in words: %j", (value, text) => {
    expect(read(value)).toBe(text);
  });

  it.each([
    [{ type: "above" }, "type: above"],
    [{ type: "near", value: { number: 1 } }, "type: near, value: (number: 1)"],
    ["{{ x }}", "{{ x }}"],
  ])("shows a form HA does not describe as it is: %j", (value, text) => {
    expect(read(value)).toBe(text);
  });

  it("is a chip to read, not to open, whatever stands there", () => {
    for (const value of [{ type: "above", value: { number: 20 } }, "20", "{{ x }}"]) {
      const block = blockWith({ threshold: value });
      const chip = block?.chips.find((item) => item.label === "Schwelle");

      expect(chip).toMatchObject({ lock: "threshold", text: read(value) });
      expect(chip?.edit).toBeUndefined();
      // The rest of the block stays to be changed
      expect(block?.readOnly).toBeUndefined();
      expect(block?.chips[0]?.edit).toBeDefined();
    }
  });

  it("a missing one asks in orange, with nothing to open and nothing in + Option", () => {
    const block = blockWith(undefined);

    expect(block?.chips.at(-1)).toEqual({
      kind: "value",
      text: "Schwelle",
      isMissing: true,
      lock: "threshold",
    });
    expect(block?.addable).toEqual([]);
  });
});
