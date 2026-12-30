// Copied from core/blueprints/recipe/__tests__/unfinished.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { inputRef, type Raw } from "../../import/tree";
import type { Ingredient } from "../recipe";
import { unfinishedInFlow, unfinishedSteps } from "../unfinished";

const automation = (parts: Raw): Raw => ({ triggers: [], conditions: [], actions: [], ...parts });
const found = (flow: Raw) =>
  unfinishedInFlow(flow).map(({ path, kind, fields }) => `${path} ${kind}: ${fields.join(", ")}`);
const condition = (step: Raw) => found(automation({ conditions: [step] }));
const trigger = (step: Raw) => found(automation({ triggers: [step] }));

const slot = (kind: string, steps: unknown): Ingredient => ({
  key: "own",
  name: "Eigene Schritte",
  description: "",
  selector: { kind, options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: steps,
});

describe("steps that are not filled in (0.17.2, Fund 73)", () => {
  it("names a template without its formula", () => {
    expect(condition({ condition: "template" })).toEqual(["conditions.0 template: value_template"]);
    expect(condition({ condition: "template", value_template: null })).toHaveLength(1);
    expect(condition({ condition: "template", value_template: "{{ true }}" })).toEqual([]);
  });

  it("takes an empty text as a value, like HA", () => {
    expect(condition({ condition: "template", value_template: "" })).toEqual([]);
    expect(condition({ condition: "state", entity_id: "sun.sun", state: "" })).toEqual([]);
  });

  it("takes an ingredient as a value, also a whole `options` or target", () => {
    expect(condition({ condition: "template", value_template: inputRef("formula") })).toEqual([]);
    expect(trigger({ trigger: "state", options: inputRef("options") })).toEqual([]);
    expect(found(automation({ conditions: inputRef("own"), actions: inputRef("steps") }))).toEqual(
      [],
    );
  });

  it("asks for one of several fields where HA needs any of them", () => {
    expect(condition({ condition: "numeric_state", entity_id: "sensor.lux" })).toEqual([
      "conditions.0 numeric_state: above",
    ]);
    expect(condition({ condition: "numeric_state", entity_id: "sensor.lux", below: 3 })).toEqual(
      [],
    );
    expect(condition({ condition: "time" })).toEqual(["conditions.0 time: after"]);
    expect(condition({ condition: "time", weekday: ["mon"] })).toEqual([]);
  });

  it("reads the fields under `options` as well", () => {
    expect(trigger({ trigger: "zone", options: { entity_id: "person.a" } })).toEqual([
      "triggers.0 zone: zone",
    ]);
    const given = { entity_id: "person.a", zone: "zone.home" };
    expect(trigger({ trigger: "zone", options: given })).toEqual([]);
  });

  it("takes any state, also none, next to an attribute", () => {
    const step = { condition: "state", entity_id: "light.a", attribute: "effect" };
    expect(condition({ ...step, state: null })).toEqual([]);
    expect(condition(step)).toEqual(["conditions.0 state: state"]);
  });

  it("finds them in branches, options, repeats, waits and groups", () => {
    const empty = { condition: "template" };
    const actions = [
      // HA itself names the branch "then"
      // oxlint-disable-next-line unicorn/no-thenable
      { if: [empty], then: [{ if: [], then: [empty] }], else: [empty] },
      { choose: [{ conditions: [empty], sequence: [empty] }], default: [empty] },
      { repeat: { until: [empty], sequence: [empty] } },
      { parallel: [{ sequence: [empty] }] },
      { wait_for_trigger: [{ trigger: "state" }] },
      { or: [empty] },
      { condition: "and", conditions: [empty] },
      { wait_template: "{{ x }}", timeout: 5, on_timeout: [empty], on_complete: empty },
    ];
    expect(unfinishedInFlow({ sequence: actions }).map((step) => step.path)).toEqual([
      "sequence.0.if.0",
      "sequence.0.then.0.then.0",
      "sequence.0.else.0",
      "sequence.1.choose.0.conditions.0",
      "sequence.1.choose.0.sequence.0",
      "sequence.1.default.0",
      "sequence.2.repeat.until.0",
      "sequence.2.repeat.sequence.0",
      "sequence.3.parallel.0.sequence.0",
      "sequence.4.wait_for_trigger.0",
      "sequence.5.or.0",
      "sequence.6.conditions.0",
      "sequence.7.on_complete.0",
      "sequence.7.on_timeout.0",
    ]);
  });

  it("takes the fields HA takes with nothing in them, as long as they are there", () => {
    expect(trigger({ trigger: "time", at: null })).toEqual([]);
    expect(trigger({ trigger: "event", event_type: null })).toEqual([]);
    expect(trigger({ trigger: "tag", tag_id: null })).toEqual([]);
    expect(condition({ condition: "trigger", id: null })).toEqual([]);
    expect(condition({ condition: "time", weekday: null })).toEqual([]);
    expect(condition({ condition: "time", after: null })).toHaveLength(1);
    expect(trigger({ trigger: "time" })).toEqual(["triggers.0 time: at"]);
  });

  it("counts a step that is switched off: HA refuses it as well", () => {
    expect(condition({ condition: "template", enabled: false })).toHaveLength(1);
  });

  it("says nothing about what HA takes: an action without data, a stop, a kind it does not know", () => {
    const actions = [
      { action: "light.turn_on" },
      { stop: null },
      { set_conversation_response: null },
      { wait_for_trigger: [] },
      { own_key_of_a_forum_blueprint: null },
    ];
    expect(found(automation({ actions }))).toEqual([]);
    expect(trigger({ trigger: "my_integration.happened" })).toEqual([]);
    expect(trigger({ trigger: "device", device_id: "x" })).toEqual([]);
  });

  it("names an action whose own value is missing", () => {
    const actions = [{ delay: null }, { repeat: { sequence: [] } }];
    expect(found(automation({ actions }))).toEqual([
      "actions.0 delay: delay",
      "actions.1 repeat: count",
    ]);
  });

  it("takes a repeat while or until without conditions, as HA does (0.17.3, Fund 85)", () => {
    // HA 2026.12.3 takes while and until as null or [], for_each as []; count and for_each not as null
    const taken = [
      { repeat: { while: null, sequence: [] } },
      { repeat: { until: null, sequence: [] } },
      { repeat: { while: [], sequence: [] } },
      { repeat: { for_each: [], sequence: [] } },
    ];
    expect(found(automation({ actions: taken }))).toEqual([]);
    const refused = [{ repeat: { count: null, sequence: [] } }, { repeat: { for_each: null } }];
    expect(found(automation({ actions: refused }))).toEqual([
      "actions.0 repeat: count",
      "actions.1 repeat: count",
    ]);
  });

  it("asks what a kind HA describes itself needs, its target as well", () => {
    const flow = automation({
      triggers: [
        { trigger: "light.turned_on" },
        { trigger: "light.turned_on", target: { area_id: "bath" }, options: { level: 1 } },
        { trigger: "light.turned_on", target: inputRef("lamp"), options: { level: 1 } },
        // HA takes a target with nothing in it
        { trigger: "light.turned_on", target: {}, options: { level: 1 } },
      ],
    });
    const steps = unfinishedInFlow(flow, {
      describedNeeds: (section, kind) =>
        section === "trigger" && kind === "light.turned_on"
          ? { fields: ["level"], hasTarget: true }
          : null,
    });
    expect(steps.map((step) => [step.path, step.fields])).toEqual([
      ["triggers.0", ["level", "target"]],
    ]);
  });

  it("looks into the default of a place for own steps and names the place", () => {
    const steps = unfinishedSteps({
      flow: automation({ actions: [{ sequence: inputRef("own") }] }),
      ingredients: [slot("action", [{ condition: "template" }])],
    });
    expect(steps).toEqual([
      {
        path: "0",
        section: "condition",
        kind: "template",
        fields: ["value_template"],
        place: "own",
      },
    ]);
    expect(
      unfinishedSteps({ flow: {}, ingredients: [slot("condition", { condition: "time" })] }),
    ).toHaveLength(1);
  });
});
