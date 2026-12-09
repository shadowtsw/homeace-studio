import type { HaState } from "../../ha/ha.types";
import { DEMO_TEMPLATE_LIMIT_ERROR, renderDemoTemplate } from "./templates";

const state = (
  entity_id: string,
  value: string,
  attributes: Record<string, unknown> = {},
): HaState => ({ entity_id, state: value, attributes });

const STATES = new Map<string, HaState>([
  ["sensor.office", state("sensor.office", "21.8", { unit_of_measurement: "°C" })],
  ["input_number.target", state("input_number.target", "22.5")],
  ["binary_sensor.window", state("binary_sensor.window", "off")],
]);

const render = (template: string): Record<string, unknown> =>
  renderDemoTemplate({ template, states: STATES });

describe("renderDemoTemplate", () => {
  it("reads the two patterns of the formula window", () => {
    expect(render("{{ states('input_number.target') | float }}")).toEqual({
      result: 22.5,
      listeners: { all: false, entities: ["input_number.target"], domains: [], time: false },
    });
    expect(render("{{ is_state('binary_sensor.window', 'off') }}")).toMatchObject({ result: true });
  });

  it("works out arithmetic and comparisons like HA", () => {
    expect(render("{{ states('sensor.office') | float + 1 }}")).toMatchObject({ result: 22.8 });
    expect(
      render("{{ states('sensor.office') | float < states('input_number.target') | float - 0.5 }}"),
    ).toMatchObject({
      result: true,
      listeners: { entities: ["input_number.target", "sensor.office"] },
    });
    expect(render("{{ (2 + 3) * 4 | round(1) }}")).toMatchObject({ result: 20 });
  });

  it("writes into text where text stands around the formula", () => {
    expect(render("Es sind {{ states('sensor.office') }} °C")).toMatchObject({
      result: "Es sind 21.8 °C",
    });
  });

  it("answers 'unknown' for an entity HA does not have, as HA does", () => {
    expect(render("{{ states('sensor.nope') }}")).toMatchObject({ result: "unknown" });
    expect(render("{{ is_state('binary_sensor.windw', 'off') }}")).toMatchObject({ result: false });
  });

  it("refuses a number from a text without a default, and takes the default", () => {
    expect(render("{{ states('sensor.nope') | float }}")).toMatchObject({ level: "ERROR" });
    expect(render("{{ states('sensor.nope') | float(0) }}")).toMatchObject({ result: 0 });
  });

  it("says what the demo cannot read instead of guessing", () => {
    expect(render("{% for s in states %}{{ s }}{% endfor %}")).toEqual({
      error: DEMO_TEMPLATE_LIMIT_ERROR,
      level: "ERROR",
    });
    expect(render("{{ now() }}")).toMatchObject({ error: "UndefinedError: 'now' is undefined" });
    expect(render("{{ x }}")).toMatchObject({ error: "UndefinedError: 'x' is undefined" });
    expect(render("{{ 1 / 0 }}")).toMatchObject({ error: "ZeroDivisionError: division by zero" });
    expect(render("{{ 1 + }}")).toMatchObject({ level: "ERROR" });
  });

  it("refuses deep brackets", () => {
    expect(render(`{{ ${"(".repeat(40)}1${")".repeat(40)} }}`)).toMatchObject({ level: "ERROR" });
  });
});
