// Copied from core/blueprints/import/__tests__/formulas.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { addBridges, bridgesIn, isJinjaName, useVariableForEntity, variablesIn } from "../formulas";
import { readBlueprint } from "../readBlueprint";
import { substitute } from "../../form/substitute";
import { valueModesAt } from "../../form/valueModes";
import { motionLight } from "../../__tests__/fixtures";

describe("variablesIn", () => {
  it("names what a template reads, not attributes, filters, calls, strings or Jinja words", () => {
    expect(variablesIn("{{ states(sensor) | float(0) < dark }}")).toEqual(["sensor", "dark"]);
    expect(variablesIn("{% for x in items %}{{ x.name }}{% endfor %}")).toEqual(["x", "items"]);
    expect(variablesIn("{{ 'lux and dark' ~ y }} and z")).toEqual(["y"]);
    expect(variablesIn("{{ now() if true else none }}")).toEqual([]);
  });

  it("knows Jinja names", () => {
    expect(isJinjaName("lux_limit")).toBe(true);
    expect(isJinjaName("1lux")).toBe(false);
    expect(isJinjaName("lux-limit")).toBe(false);
    expect(isJinjaName("if")).toBe(false);
  });
});

describe("useVariableForEntity", () => {
  it("replaces the quoted entity only inside the template's code", () => {
    const result = useVariableForEntity({
      template: "Lux 'sensor.lux': {{ states('sensor.lux') }} {{ \"sensor.lux\" }}",
      entityId: "sensor.lux",
      variable: "lux",
    });
    expect(result).toEqual({ template: "Lux 'sensor.lux': {{ states(lux) }} {{ lux }}", count: 2 });
  });

  it("counts 0 when the entity is not quoted", () => {
    const result = useVariableForEntity({
      template: "{{ states.sensor.lux.state }}",
      entityId: "sensor.lux",
      variable: "lux",
    });
    expect(result.count).toBe(0);
  });
});

describe("bridges", () => {
  it("puts bridges first in their list and the variables before the steps", () => {
    const body = addBridges({
      body: { actions: [], variables: { doubled: "{{ lux * 2 }}" }, triggers: [] },
      bridges: [
        { variable: "lux", input: "lux_input" },
        { variable: "door", input: "door", isTriggerVariable: true },
      ],
    });
    expect(Object.keys(body)).toEqual(["trigger_variables", "variables", "actions", "triggers"]);
    expect(Object.keys(body.variables as object)).toEqual(["lux", "doubled"]);
    expect(body.trigger_variables).toEqual({ door: { "!input": "door" } });
    expect(bridgesIn(body)).toEqual([
      { variable: "door", input: "door", isTriggerVariable: true },
      { variable: "lux", input: "lux_input" },
    ]);
  });

  it("reads bridges only at the top", () => {
    expect(bridgesIn({ actions: [{ variables: { a: { "!input": "a" } } }] })).toEqual([]);
  });
});

describe("substitute", () => {
  const model = readBlueprint(motionLight());

  it("fills in values and defaults, own keys win", () => {
    const values = { motion: "binary_sensor.a", light: { entity_id: "light.a" } };
    const { config, missing } = substitute({
      body: model.body,
      inputs: model.inputs,
      values,
      own: { actions: [], alias: "Own", use_blueprint: { path: "x" } },
    });
    expect(missing).toEqual([]);
    expect(config).toMatchObject({
      alias: "Own",
      variables: { lux_limit: 30 },
      triggers: [{ entity_id: "binary_sensor.a" }],
      actions: [],
    });
    expect(config?.use_blueprint).toBeUndefined();

    // The values are copied: changing the config does not change them
    const triggers = (config ?? {}).triggers as { entity_id: string }[];
    triggers[0]!.entity_id = "x";
    expect(values.motion).toBe("binary_sensor.a");
  });

  it("names required inputs without a value", () => {
    expect(substitute({ body: model.body, inputs: model.inputs, values: {} })).toEqual({
      config: null,
      missing: ["motion", "light"],
    });
  });
});

describe("valueModesAt", () => {
  const flow = {
    trigger_variables: { a: 1 },
    variables: { x: 1 },
    max: 3,
    triggers: [
      { trigger: "numeric_state", entity_id: "sensor.t", above: 20, for: "00:01:00" },
      { trigger: "time", at: "07:00:00" },
      { trigger: "template", value_template: "{{ true }}" },
      { trigger: "state", entity_id: "light.a", to: "on" },
    ],
    conditions: [
      { condition: "state", entity_id: "light.a", state: "on" },
      {
        condition: "and",
        conditions: [{ condition: "numeric_state", entity_id: "s.x", below: 5 }],
      },
    ],
    actions: [
      { action: "light.turn_on", data: { brightness: 5 } },
      {
        if: [{ condition: "numeric_state", entity_id: "s.x", above: 1 }],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [{ delay: 5 }],
      },
      { wait_for_trigger: [{ trigger: "numeric_state", entity_id: "s.y", above: 3 }] },
    ],
  };
  const fixedOnly = { fixed: true, helperEntity: false, formula: false };
  const formula = { fixed: true, helperEntity: false, formula: true };
  const helper = { fixed: true, helperEntity: true, formula: false };

  it.each([
    ["trigger_variables.a", fixedOnly],
    ["max", fixedOnly],
    ["variables.x", formula],
    ["triggers.0.above", helper],
    ["triggers.0.for", formula],
    ["triggers.1.at", helper],
    ["triggers.2.value_template", formula],
    ["triggers.3.to", fixedOnly],
    ["conditions.0.state", helper],
    ["conditions.1.conditions.0.below", helper],
    ["actions.0.data.brightness", formula],
    ["actions.1.if.0.above", helper],
    ["actions.1.then.0.delay", formula],
    ["actions.2.wait_for_trigger.0.above", helper],
  ])("%s", (path, modes) => {
    expect(valueModesAt(flow, path)).toEqual(modes);
  });
});
