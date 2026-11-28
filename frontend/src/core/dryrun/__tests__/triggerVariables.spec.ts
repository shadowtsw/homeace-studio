// Copied from core/dryrun/__tests__/triggerVariables.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { triggerVariables } from "../triggerVariables";

const CONFIG = {
  triggers: [
    {
      trigger: "numeric_state",
      entity_id: ["sensor.door_battery", "sensor.hall_battery"],
      below: 20,
      id: "weak",
    },
    { platform: "time", at: "07:00:00" },
  ],
  actions: [],
};
const STATES = { "sensor.hall_battery": { state: "12", attributes: { unit_of_measurement: "%" } } };

describe("triggerVariables", () => {
  it("names the trigger, the changed entity and its state", () => {
    const variables = triggerVariables({
      config: CONFIG,
      states: STATES,
      trigger: { kind: "trigger", index: 0, entityId: "sensor.hall_battery" },
    });

    expect(variables).toEqual({
      trigger: {
        id: "weak",
        idx: "0",
        platform: "numeric_state",
        entity_id: "sensor.hall_battery",
        to_state: {
          entity_id: "sensor.hall_battery",
          state: "12",
          attributes: { unit_of_measurement: "%" },
        },
      },
    });
  });

  it("takes the first entity when none is named, and its place as id without one", () => {
    const first = triggerVariables({
      config: CONFIG,
      states: {},
      trigger: { kind: "trigger", index: 0 },
    });
    expect(first.trigger.entity_id).toBe("sensor.door_battery");
    expect(first.trigger.to_state).toBeUndefined();

    const time = triggerVariables({
      config: CONFIG,
      states: {},
      trigger: { kind: "trigger", index: 1 },
    });
    expect(time).toEqual({ trigger: { id: "1", idx: "1", platform: "time" } });
  });

  it("a run by hand gives what HA gives: no id", () => {
    expect(triggerVariables({ config: CONFIG, states: {}, trigger: { kind: "manual" } })).toEqual({
      trigger: { platform: null },
    });
    expect(
      triggerVariables({ config: CONFIG, states: {}, trigger: { kind: "trigger", index: 9 } }),
    ).toEqual({ trigger: { platform: null } });
  });

  it("ignores an entity id that is no entity id", () => {
    const variables = triggerVariables({
      config: CONFIG,
      states: {},
      trigger: { kind: "trigger", index: 0, entityId: "{{ evil }}" },
    });

    expect(variables.trigger.entity_id).toBe("sensor.door_battery");
  });
});
