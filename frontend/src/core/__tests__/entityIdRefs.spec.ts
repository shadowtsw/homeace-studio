// Copied from core/__tests__/entityIdRefs.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { countEntityId, replaceEntityId } from "../entityIdRefs";

const CONFIG = {
  triggers: [{ trigger: "state", entity_id: "light.terrace", to: "on" }],
  conditions: [{ condition: "state", entity_id: ["light.terrace", "light.terrace_paths"] }],
  actions: [
    { action: "light.turn_on", target: { entity_id: "light.terrace" } },
    { action: "script.light_terrace" },
    { wait_template: "{{ is_state('light.terrace', 'off') and states.xlight.terrace }}" },
  ],
};

describe("countEntityId", () => {
  it("counts the whole ID in fields, lists and templates", () => {
    expect(countEntityId({ value: CONFIG, entityId: "light.terrace" })).toBe(4);
  });

  it("leaves service names out: action: script.x calls the script by its key", () => {
    expect(countEntityId({ value: CONFIG, entityId: "script.light_terrace" })).toBe(0);
  });
});

describe("replaceEntityId", () => {
  it("replaces every occurrence and nothing that only looks alike", () => {
    const next = replaceEntityId({
      value: CONFIG,
      from: "light.terrace",
      to: "light.patio",
    }) as typeof CONFIG;

    expect(next.triggers[0]?.entity_id).toBe("light.patio");
    expect(next.conditions[0]?.entity_id).toEqual(["light.patio", "light.terrace_paths"]);
    expect(next.actions[0]).toEqual({
      action: "light.turn_on",
      target: { entity_id: "light.patio" },
    });
    expect(next.actions[2]?.wait_template).toBe(
      "{{ is_state('light.patio', 'off') and states.xlight.terrace }}",
    );
    expect(countEntityId({ value: next, entityId: "light.terrace" })).toBe(0);
  });

  it("keeps service calls as they are", () => {
    const next = replaceEntityId({
      value: CONFIG,
      from: "script.light_terrace",
      to: "script.patio",
    }) as typeof CONFIG;

    expect(next.actions[1]).toEqual({ action: "script.light_terrace" });
  });
});

// H4 of the counter-review of Session 149: both stayed on the old ID without a word
describe("the ID as a key and behind `states.`", () => {
  const SCENE = {
    actions: [
      {
        action: "scene.apply",
        data: {
          entities: {
            "light.terrace": { state: "on", brightness: 120 },
            "light.terrace_2": "off",
            "note light.terrace": "a key that only holds the ID in a text",
          },
        },
      },
      {
        variables: {
          level: "{{ states.light.terrace.attributes.brightness | int(0) }}",
          other: "{{ states.light.terrace_2.state }} {{ states.light.terrace }}",
          far: "{{ my.states.light.terrace.state }} {{ xstates.light.terrace }}",
        },
      },
    ],
  };

  it("counts a key that is the whole ID, and `states.<id>` followed by a dot or the end", () => {
    // The key, `states.….attributes`, `states.…` before " }}": three; no near miss among them
    expect(countEntityId({ value: SCENE, entityId: "light.terrace" })).toBe(3);
    expect(countEntityId({ value: SCENE, entityId: "light.terrace_2" })).toBe(2);
  });

  it("replaces them and leaves every near miss as it is", () => {
    const next = replaceEntityId({
      value: SCENE,
      from: "light.terrace",
      to: "light.patio",
    }) as typeof SCENE;

    // The same order of keys, the value under the key untouched
    expect(Object.entries(next.actions[0]?.data?.entities ?? {})).toEqual([
      ["light.patio", { state: "on", brightness: 120 }],
      ["light.terrace_2", "off"],
      ["note light.terrace", "a key that only holds the ID in a text"],
    ]);
    expect(next.actions[1]?.variables).toEqual({
      level: "{{ states.light.patio.attributes.brightness | int(0) }}",
      other: "{{ states.light.terrace_2.state }} {{ states.light.patio }}",
      far: "{{ my.states.light.terrace.state }} {{ xstates.light.terrace }}",
    });
    expect(countEntityId({ value: next, entityId: "light.terrace" })).toBe(0);
    expect(countEntityId({ value: next, entityId: "light.patio" })).toBe(3);
  });

  it("keeps a key on the old ID when the new ID is a key there already: none is lost", () => {
    const both = { entities: { "light.terrace": "on", "light.patio": "off" } };

    const next = replaceEntityId({ value: both, from: "light.terrace", to: "light.patio" });

    expect(next).toEqual(both);
  });

  it("still leaves a service name alone that looks like `states.<id>`", () => {
    const call = { action: "states.light.terrace", service: "light.terrace" };

    expect(countEntityId({ value: call, entityId: "light.terrace" })).toBe(0);
    expect(replaceEntityId({ value: call, from: "light.terrace", to: "light.patio" })).toEqual(
      call,
    );
  });
});
