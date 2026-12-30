// Copied from core/blueprints/form/__tests__/valueModes.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { isInCheck, valueModesAt } from "../valueModes";

const ONLY_FIXED = { fixed: true, helperEntity: false, formula: false };
const FORMULA = { fixed: true, helperEntity: false, formula: true };
const HELPER_ENTITY = { fixed: true, helperEntity: true, formula: false };

const THEN = ["th", "en"].join("");

const flow = {
  alias: "Test",
  mode: "single",
  trigger_variables: { limit: 5 },
  variables: { floor: 1 },
  triggers: [
    { trigger: "numeric_state", entity_id: "sensor.lux", above: 10, for: "00:01:00" },
    { trigger: "time", at: "07:00:00" },
    { trigger: "state", entity_id: "light.a", to: "on" },
  ],
  conditions: [
    { condition: "state", entity_id: "light.a", state: "on" },
    { condition: "template", value_template: "{{ true }}" },
    { condition: "numeric_state", entity_id: "sensor.t", below: 3 },
  ],
  actions: [
    { action: "light.turn_on", data: { brightness: 100 } },
    {
      if: [{ condition: "state", entity_id: "light.a", state: "off" }],
      // HA's key is "then"; a literal key of that name trips the thenable lint rule
      ...Object.fromEntries([[THEN, [{ action: "light.turn_on", data: { brightness: 50 } }]]]),
      else: [{ delay: { seconds: 5 } }],
    },
    {
      choose: [
        {
          conditions: [{ condition: "numeric_state", entity_id: "sensor.t", above: 20 }],
          sequence: [{ action: "notify.me", data: { message: "hot" } }],
        },
      ],
      default: [{ action: "notify.me", data: { message: "ok" } }],
    },
    { wait_for_trigger: [{ trigger: "time", at: "08:00:00" }] },
    { wait_template: "{{ true }}", timeout: 5, continue_on_timeout: true, enabled: true },
    { stop: "Done", error: true },
    { device_id: "abc", domain: "light", type: "turn_on", brightness_pct: 50 },
    { action: "script.x", data: { enabled: true, error: true }, continue_on_error: true },
    { scene: "scene.movie" },
    { wait_for_trigger: [{ trigger: "device", device_id: "abc", domain: "light", for: "0:05" }] },
    { condition: "numeric_state", entity_id: "sensor.t", above: 20 },
    { condition: "state", entity_id: "light.a", state: "on", for: "00:05:00" },
    { or: [{ condition: "numeric_state", entity_id: "sensor.t", below: 3 }] },
    { event: "my_event", alias: "Tell", event_data: { stop: "x", alias: "y" } },
    {
      action: "script.x",
      response_variable: "answer",
      data: { list: [{ alias: 1, condition: "a" }] },
    },
    { repeat: { for_each: [1, { alias: "a" }], sequence: [{ alias: "Step", delay: 5 }] } },
    { set_conversation_response: "Done" },
    { if: { condition: "numeric_state", entity_id: "sensor.t", above: 20 } },
    { choose: [{ alias: "First", conditions: "{{ true }}", sequence: [] }] },
  ],
};

const script = {
  alias: "Script",
  description: "What it does",
  icon: "mdi:run",
  fields: { light: { name: "Light", default: 5, required: true } },
  sequence: [{ action: "light.turn_on", data: { brightness: 5 } }],
};

describe("valueModesAt", () => {
  describe("outside every block", () => {
    it("takes fixed values only at the top-level settings", () => {
      expect(valueModesAt(flow, "mode")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "max")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "max_exceeded")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "trigger_variables.limit")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "alias")).toEqual(ONLY_FIXED);
    });

    it("takes fixed values only in the fields and the texts of a script (review 328, 2)", () => {
      for (const key of ["name", "default", "required"]) {
        expect(valueModesAt(script, `fields.light.${key}`)).toEqual(ONLY_FIXED);
      }
      for (const key of ["alias", "description", "icon"]) {
        expect(valueModesAt(script, key)).toEqual(ONLY_FIXED);
      }
      expect(valueModesAt(script, "sequence.0.data.brightness")).toEqual(FORMULA);
    });

    it("takes a formula in the variables", () => {
      expect(valueModesAt(flow, "variables.floor")).toEqual(FORMULA);
    });

    it("takes fixed values only in a trigger or condition list that holds no block there", () => {
      expect(valueModesAt(flow, "triggers.9.x")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "conditions.9.x")).toEqual(ONLY_FIXED);
    });
  });

  describe("in a trigger", () => {
    it("takes a helper's entity ID for a limit, but no formula", () => {
      expect(valueModesAt(flow, "triggers.0.above")).toEqual(HELPER_ENTITY);
    });

    it("takes a formula for `for`", () => {
      expect(valueModesAt(flow, "triggers.0.for")).toEqual(FORMULA);
    });

    it("takes a helper's entity ID for the time of a time trigger, never a formula", () => {
      expect(valueModesAt(flow, "triggers.1.at")).toEqual(HELPER_ENTITY);
    });

    it("takes fixed values only at the other keys", () => {
      expect(valueModesAt(flow, "triggers.2.to")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "triggers.0.entity_id")).toEqual(ONLY_FIXED);
    });
  });

  describe("in a condition", () => {
    it("takes a helper's entity ID for a state and a limit", () => {
      expect(valueModesAt(flow, "conditions.0.state")).toEqual(HELPER_ENTITY);
      expect(valueModesAt(flow, "conditions.2.below")).toEqual(HELPER_ENTITY);
    });

    it("takes a formula in a template condition", () => {
      expect(valueModesAt(flow, "conditions.1.value_template")).toEqual(FORMULA);
    });
  });

  describe("in an action", () => {
    it("takes a formula", () => {
      expect(valueModesAt(flow, "actions.0.data.brightness")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.1.then.0.data.brightness")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.1.else.0.delay.seconds")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.2.choose.0.sequence.0.data.message")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.2.default.0.data.message")).toEqual(FORMULA);
    });

    it("reads the steps after a wait as steps (HA 2027.1)", () => {
      const state = { condition: "state", entity_id: "light.a", state: "on" };
      const step = { action: "light.turn_on", enabled: true, data: { brightness: 50 } };
      const wait = {
        wait_template: "{{ x }}",
        timeout: 5,
        on_complete: [state],
        on_timeout: [step],
      };
      const waiting = { actions: [wait] };

      expect(isInCheck(waiting, "actions.0.on_complete.0.state")).toBe(true);
      expect(valueModesAt(waiting, "actions.0.on_complete.0.entity_id")).toEqual(ONLY_FIXED);
      expect(valueModesAt(waiting, "actions.0.on_timeout.0.enabled")).toEqual(ONLY_FIXED);
      expect(valueModesAt(waiting, "actions.0.on_timeout.0.data.brightness")).toEqual(FORMULA);
    });

    it("takes fixed values only at the settings of a step HA refuses a formula for", () => {
      expect(valueModesAt(flow, "actions.4.continue_on_timeout")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.4.enabled")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.4.timeout")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.5.error")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.5.stop")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.7.continue_on_error")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.8.scene")).toEqual(ONLY_FIXED);
    });

    it("takes fixed values only for what HA keeps as text (review 328, 2)", () => {
      expect(valueModesAt(flow, "actions.13.event")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.13.alias")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.14.response_variable")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.15.repeat.sequence.0.alias")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.18.choose.0.alias")).toEqual(ONLY_FIXED);
    });

    it("takes a formula where HA works one out", () => {
      expect(valueModesAt(flow, "actions.15.repeat.for_each.0")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.15.repeat.for_each.1.alias")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.16.set_conversation_response")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.18.choose.0.conditions")).toEqual(FORMULA);
    });

    it("reads a condition used as a step like any other (review 328, 2)", () => {
      expect(valueModesAt(flow, "actions.10.above")).toEqual(HELPER_ENTITY);
      expect(valueModesAt(flow, "actions.11.state")).toEqual(HELPER_ENTITY);
      expect(valueModesAt(flow, "actions.11.for")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.12.or.0.below")).toEqual(HELPER_ENTITY);
      expect(valueModesAt(flow, "actions.17.if.above")).toEqual(HELPER_ENTITY);
      expect(isInCheck(flow, "actions.10.above")).toBe(true);
    });

    it("never takes a key inside the data for a setting or a condition", () => {
      expect(valueModesAt(flow, "actions.13.event_data.stop")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.13.event_data.alias")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.14.data.list.0.alias")).toEqual(FORMULA);
      expect(isInCheck(flow, "actions.14.data.list.0.alias")).toBe(false);
    });

    it("takes a formula at a field of the data that is called the same", () => {
      expect(valueModesAt(flow, "actions.7.data.enabled")).toEqual(FORMULA);
      expect(valueModesAt(flow, "actions.7.data.error")).toEqual(FORMULA);
    });

    it("takes fixed values only in a device action and for a device trigger's `for`", () => {
      expect(valueModesAt(flow, "actions.6.brightness_pct")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "actions.9.wait_for_trigger.0.for")).toEqual(ONLY_FIXED);
    });

    it("finds the condition of an if inside an action", () => {
      expect(valueModesAt(flow, "actions.1.if.0.state")).toEqual(HELPER_ENTITY);
    });

    it("finds the condition of a choose option inside an action", () => {
      expect(valueModesAt(flow, "actions.2.choose.0.conditions.0.above")).toEqual(HELPER_ENTITY);
    });

    it("finds the trigger a wait_for_trigger holds", () => {
      expect(valueModesAt(flow, "actions.3.wait_for_trigger.0.at")).toEqual(HELPER_ENTITY);
    });
  });

  it("does not follow a path that leaves the flow", () => {
    expect(valueModesAt({}, "actions.0.data.x")).toEqual(FORMULA);
    expect(valueModesAt({ triggers: "text" }, "triggers.0.at")).toEqual(ONLY_FIXED);
  });

  it("tells a place in a trigger or condition from one in a step", () => {
    expect(isInCheck(flow, "triggers.0.for")).toBe(true);
    expect(isInCheck(flow, "actions.1.if.0.state")).toBe(true);
    expect(isInCheck(flow, "actions.0.data.brightness")).toBe(false);
    expect(isInCheck(flow, "variables.floor")).toBe(false);
  });

  it("never reads from the prototype", () => {
    expect(() => valueModesAt({}, "__proto__.0.x")).not.toThrow();
    expect(() => valueModesAt({}, "constructor.0.x")).not.toThrow();
  });
});
