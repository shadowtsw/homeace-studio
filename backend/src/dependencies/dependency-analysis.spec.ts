import type { HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import {
  buildDependencyIndex,
  collectRoleRefs,
  templateHelperIndex,
  type DependencyRole,
} from "./dependency-analysis";

const known = (...ids: string[]) => {
  const set = new Set(ids);
  return (id: string) => set.has(id);
};
const roles = (refs: Map<string, Set<DependencyRole>>) =>
  Object.fromEntries([...refs].map(([id, set]) => [id, [...set].sort()]));

describe("collectRoleRefs", () => {
  it("tells triggers, conditions, actions and calls apart", () => {
    const refs = collectRoleRefs({
      config: {
        triggers: [{ trigger: "state", entity_id: "binary_sensor.motion", to: "on" }],
        conditions: [{ condition: "state", entity_id: "light.terrace", state: "off" }],
        actions: [
          { action: "light.turn_on", target: { entity_id: ["light.terrace", "light.path"] } },
          { action: "scene.turn_on", target: { entity_id: "scene.cozy" } },
          { action: "script.good_night" },
          { action: "script.turn_on", target: { entity_id: "script.all_off" } },
        ],
      },
      isKnown: known(),
    });

    expect(roles(refs)).toEqual({
      "binary_sensor.motion": ["trigger"],
      "light.terrace": ["action", "condition"],
      "light.path": ["action"],
      "scene.cozy": ["call"],
      "script.good_night": ["call"],
      "script.all_off": ["call"],
    });
  });

  it("counts what if, choose, repeat and wait check as conditions", () => {
    const refs = collectRoleRefs({
      config: {
        sequence: [
          { condition: "state", entity_id: "input_boolean.guest", state: "off" },
          {
            if: [{ condition: "numeric_state", entity_id: "sensor.moisture", below: 20 }],
            then: [{ action: "valve.open_valve", target: { entity_id: "valve.lawn" } }],
          },
          {
            choose: [
              {
                conditions: [{ condition: "state", entity_id: "sun.sun", state: "below_horizon" }],
                sequence: [{ action: "light.turn_on", entity_id: "light.porch" }],
              },
            ],
          },
          {
            wait_for_trigger: [{ trigger: "state", entity_id: "binary_sensor.door" }],
            timeout: 5,
            // What runs after the wait switches, it does not check (HA 2027.1)
            on_complete: [{ action: "light.turn_off", target: { entity_id: "light.hall" } }],
            on_timeout: [{ action: "script.alarm" }],
          },
        ],
      },
      isKnown: known(),
    });

    expect(roles(refs)).toEqual({
      "input_boolean.guest": ["condition"],
      "sensor.moisture": ["condition"],
      "valve.lawn": ["action"],
      "sun.sun": ["condition"],
      "light.porch": ["action"],
      "binary_sensor.door": ["condition"],
      "light.hall": ["action"],
      "script.alarm": ["call"],
    });
  });

  it("reads known entities from templates as values, and skips words that only look like IDs", () => {
    const refs = collectRoleRefs({
      config: {
        actions: [
          {
            action: "light.turn_on",
            target: { entity_id: "light.terrace" },
            data: { brightness_pct: "{{ states('input_number.brightness') | int }}" },
          },
          { action: "notify.phone", data: { message: "{{ states.sensor.power.state }} W" } },
        ],
      },
      isKnown: known("input_number.brightness", "sensor.power", "light.terrace"),
    });

    expect(roles(refs)).toEqual({
      "light.terrace": ["action"],
      "input_number.brightness": ["value"],
      "sensor.power": ["value"],
    });
  });
});

describe("buildDependencyIndex", () => {
  const state = (entity_id: string, attributes: HaState["attributes"] = {}): HaState => ({
    entity_id,
    state: "on",
    attributes,
  });

  it("indexes flows, scene and group members, and maps scripts called by key", () => {
    const index = buildDependencyIndex({
      states: [
        state("light.a"),
        state("script.renamed"),
        state("scene.evening", { entity_id: ["light.a", "light.b"] }),
        state("group.lights", { entity_id: ["light.a"] }),
      ],
      registry: [
        { entity_id: "script.renamed", platform: "script", unique_id: "old_key" },
      ] as HaEntityRegistryEntry[],
      configs: new Map<string, unknown>([
        [
          "automation.x",
          {
            triggers: [{ trigger: "state", entity_id: "light.a" }],
            actions: [
              { action: "script.old_key" },
              { action: "automation.trigger", target: { entity_id: "automation.x" } },
            ],
          },
        ],
      ]),
    });

    expect(roles(index.get("automation.x")!)).toEqual({
      "light.a": ["trigger"],
      "script.renamed": ["call"],
    });
    expect(roles(index.get("scene.evening")!)).toEqual({
      "light.a": ["member"],
      "light.b": ["member"],
    });
    expect([...index.get("group.lights")!.keys()]).toEqual(["light.a"]);
  });
});

// 0.18, Fund 201: "Wird nirgends benutzt" for a number helper a template helper compares with
describe("templateHelperIndex", () => {
  const state = (entityId: string) =>
    ({ entity_id: entityId, state: "1", attributes: {} }) as unknown as HaState;

  it("tells what formulas read from what actions switch and start", () => {
    const index = templateHelperIndex({
      states: ["input_number.limit", "input_select.mode", "switch.wallbox"].map(state),
      registry: [],
      formulas: new Map([
        [
          "switch.wallbox_template",
          [
            "{{ is_state('switch.wallbox', 'on') }}",
            "{% if states('input_number.limit') | float > 1 %}{{ true }}{% endif %}",
            "{% if is_state('input_select.mode', 'eco') %}on{% endif %}",
            [
              { action: "switch.turn_on", target: { entity_id: "switch.wallbox" } },
              { action: "script.turn_on", target: { entity_id: "script.notify" } },
            ],
          ],
        ],
      ]),
    });

    expect(
      roles(index.get("switch.wallbox_template") ?? new Map<string, Set<DependencyRole>>()),
    ).toEqual({
      "switch.wallbox": ["action", "value"],
      "input_number.limit": ["value"],
      "input_select.mode": ["value"],
      "script.notify": ["call"],
    });
  });

  it("does not list a helper that reads itself as its own user", () => {
    const index = templateHelperIndex({
      states: [state("sensor.counter")],
      registry: [],
      formulas: new Map([["sensor.counter", ["{{ states('sensor.counter') | int + 1 }}"]]]),
    });

    expect(index.get("sensor.counter")?.size).toBe(0);
  });
});
