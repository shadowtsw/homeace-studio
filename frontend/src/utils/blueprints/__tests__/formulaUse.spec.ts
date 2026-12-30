import { describe, expect, it } from "vitest";

import type { FieldKind } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { ingredientsRead } from "@/utils/blueprints/formulaInputs";
import { outageOf } from "@/utils/templates/formulaOutage";

import { formulaUseOf } from "../formulaUse";

const ref = { "!input": "x" };

/** The use of an ingredient of that kind in this flow. */
const useOf = (field: FieldKind, flow: object, extra: Partial<Ingredient> = {}) => {
  const ingredient = { key: "x", name: "Wert", field, ...extra } as Ingredient;
  const recipe = { ingredients: [ingredient], flow } as unknown as Recipe;
  return formulaUseOf({ recipe, ingredient });
};
const step = (action: string, data: object) => ({ actions: [{ action, data }] });
const kinds = (text: string, use: ReturnType<typeof useOf>) =>
  outageOf(text, use).map(({ kind }) => kind);

const NUMBER = "{{ states('sensor.t') | float }}";
const WITH_DEFAULT = "{{ states('sensor.t') | float(5) }}";
const PLAIN = "{{ states('sensor.t') }}";
const QUESTION = "{{ is_state('sensor.t', 'on') }}";
const ATTRIBUTE = "{{ state_attr('sun.sun', 'elevation') }}";
const IN_TEXT = "Es sind {{ state_attr('sun.sun', 'elevation') }} Grad";

/** Measured on HA 2025.8.0 and 2026.12.3 (30.12.), the same on both. */
describe("what an entity that is out does at the places of an ingredient (review 328, 3)", () => {
  it("ends the run where HA checks the field: yes/no, a time, a duration, a number", () => {
    const places: [FieldKind, object][] = [
      ["boolean", step("media_player.shuffle_set", { shuffle: ref })],
      ["time", step("input_datetime.set_datetime", { time: ref })],
      ["duration", step("timer.start", { duration: ref })],
      ["duration", { actions: [{ delay: ref }] }],
      ["number", step("input_number.set_value", { value: ref })],
      ["number", step("timer.start", { duration: { minutes: ref } })],
    ];
    for (const [field, flow] of places) {
      expect(kinds(PLAIN, useOf(field, flow))).toEqual(["stops"]);
      expect(kinds(ATTRIBUTE, useOf(field, flow))).toEqual(["stops"]);
      expect(kinds(QUESTION, useOf(field, flow))).toEqual(["no"]);
    }
  });

  it("sends the word where HA hands it on: a script, a notification's data, a variable of a step", () => {
    const flows = [
      step("script.gute_nacht", { leise: ref }),
      step("script.turn_on", { variables: { leise: ref } }),
      step("notify.handy", { message: "x", data: { push: { leise: ref } } }),
      { sequence: [{ variables: { leise: ref } }] },
    ];
    for (const flow of flows) {
      expect(kinds(PLAIN, useOf("boolean", flow))).toEqual(["word"]);
      expect(kinds(ATTRIBUTE, useOf("boolean", flow))).toEqual(["word"]);
      expect(kinds(NUMBER, useOf("number", flow))).toEqual(["stops"]);
    }
  });

  it("ends the run once one of several places checks it", () => {
    const flow = {
      actions: [
        { action: "script.x", data: { leise: ref } },
        { action: "media_player.shuffle_set", data: { shuffle: ref } },
      ],
    };
    expect(kinds(PLAIN, useOf("boolean", flow))).toEqual(["stops"]);
  });

  it("says nothing at an event: HA sends it without its data", () => {
    const flow = { actions: [{ event: "x", event_data: { wert: ref } }] };
    expect(useOf("number", flow).isSent).toBe(false);
  });

  it("says only what is measured where the blueprint reads a variable", () => {
    const places = [
      useOf("number", { actions: [] }, { bridges: [{ variable: "x" }] }),
      useOf("text", { variables: { list: [ref] }, actions: [] }),
    ];
    for (const use of places) {
      expect(use.isSent).toBe(true);
      expect(kinds(NUMBER, use)).toEqual(["noStart"]);
      expect(kinds(WITH_DEFAULT, use)).toEqual(["default"]);
      expect(kinds(QUESTION, use)).toEqual(["no"]);
      for (const text of [PLAIN, ATTRIBUTE, IN_TEXT]) expect(kinds(text, use)).toEqual([]);
    }
  });

  it("says nothing in a trigger or a condition, also one among the steps", () => {
    const flows = [
      { triggers: [{ trigger: "state", for: ref }] },
      { actions: [{ condition: "numeric_state", above: ref }] },
    ];
    for (const flow of flows) expect(useOf("number", flow).isSent).toBe(false);
  });
});

describe("the names only a run knows (review 328, 7)", () => {
  it("names the ingredient behind a variable, else the variable", () => {
    const flow = {
      fields: { farbe: {} },
      trigger_variables: { grenze: 5 },
      variables: { doppelt: 2 },
      actions: [
        { variables: { innen: 1 } },
        { action: "weather.get_forecasts", response_variable: "wetter" },
        { action: "notify.x", data: { message: ref } },
      ],
    };
    const { runNames } = useOf("text", flow, { bridges: [{ variable: "minuten" }] });
    const read = (text: string) => ingredientsRead({ text, variables: runNames ?? new Map() });

    expect(read("Aus in {{ minuten }} Minuten")).toEqual(["Wert"]);
    for (const name of ["farbe", "grenze", "doppelt", "innen", "wetter"]) {
      expect(read(`{{ ${name} }}`)).toEqual([name]);
    }
    expect(read("{{ trigger.to_state.state }}")).toEqual(["trigger"]);
    expect(read("{{ states('sensor.t') }} {{ tippfehler }}")).toEqual([]);
  });
});
