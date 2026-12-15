// Copied from core/blueprints/form/__tests__/valueModes.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { valueModesAt } from "../valueModes";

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
  ],
};

describe("valueModesAt", () => {
  describe("outside every block", () => {
    it("takes fixed values only at the top-level settings", () => {
      expect(valueModesAt(flow, "mode")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "max")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "max_exceeded")).toEqual(ONLY_FIXED);
      expect(valueModesAt(flow, "trigger_variables.limit")).toEqual(ONLY_FIXED);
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

  it("never reads from the prototype", () => {
    expect(() => valueModesAt({}, "__proto__.0.x")).not.toThrow();
    expect(() => valueModesAt({}, "constructor.0.x")).not.toThrow();
  });
});
