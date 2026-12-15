import { describe, expect, it } from "vitest";

import type { DisplayBlock, DisplayFlow, FlowChange } from "@/types/editor";

import { applyFlowChange } from "../flowChanges";
import { checksOf, planEventCheck, triggerIdOf } from "../eventChecks";

const ENTITY = "event.dimmer_action";
const NAME = "Living room dimmer";

/** A display block as far as the plan reads it: id, position, raw, branches. */
function block({
  id,
  listPath,
  index,
  raw,
  branches = [],
}: {
  id: string;
  listPath: string[];
  index: number;
  raw: unknown;
  branches?: DisplayBlock["branches"];
}): DisplayBlock {
  return {
    id,
    section: listPath[0] === "triggers" ? "trigger" : "action",
    icon: "",
    title: "",
    chips: [],
    defaults: [],
    branches,
    position: { listPath, index, count: 0 },
    isDisabled: false,
    addable: [],
    isUnknown: false,
    raw,
  };
}

/** A flow as far as the plan reads it, built from a config. */
function flowOf(config: { triggers?: unknown[]; actions?: unknown[] }): DisplayFlow {
  const triggers = (config.triggers ?? []).map((raw, index) =>
    block({ id: `triggers.${index}`, listPath: ["triggers"], index, raw }),
  );
  const actions = (config.actions ?? []).map((raw, index) =>
    block({ id: `actions.${index}`, listPath: ["actions"], index, raw }),
  );

  return {
    mode: "single",
    triggers,
    conditions: [],
    actions,
    add: {
      triggers: { section: "trigger", listPath: ["triggers"] },
      conditions: { section: "condition", listPath: ["conditions"] },
      actions: { section: "action", listPath: ["actions"] },
    },
  };
}

const trigger = (extra: Record<string, unknown> = {}) => ({
  trigger: "event.received",
  target: { entity_id: ENTITY },
  options: { event_type: ["press_release"] },
  ...extra,
});

const applyAll = (config: Record<string, unknown>, changes: FlowChange[]) =>
  changes.reduce((current, change) => applyFlowChange({ config: current, change }), config);

describe("planEventCheck (0.17.0, Fund 18, form b)", () => {
  it("adds the trigger with HA's trigger ID and a Wenn / Dann that checks the value", () => {
    const config = { triggers: [], actions: [] };
    const plan = planEventCheck({
      flow: flowOf(config),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "combo", combo: { button: "up" } },
      name: NAME,
    });
    if (plan.kind !== "changes") throw new Error(plan.kind);

    expect(plan.isTriggerNew).toBe(true);
    expect(plan.flashId).toBe("actions.0");
    expect(applyAll(config, plan.changes)).toEqual({
      triggers: [trigger({ id: "Living room dimmer · press_release" })],
      actions: [
        {
          if: [
            { condition: "trigger", id: "Living room dimmer · press_release" },
            { condition: "state", entity_id: ENTITY, attribute: "button", state: "up" },
          ],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [],
        },
      ],
    });
  });

  it("gives a second value its own Wenn / Dann, never a second trigger", () => {
    const config = {
      triggers: [trigger({ id: "Remote" })],
      actions: [
        {
          if: [
            { condition: "trigger", id: "Remote" },
            { condition: "state", entity_id: ENTITY, attribute: "button", state: "up" },
          ],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [{ action: "light.turn_on" }],
        },
      ],
    };
    const plan = planEventCheck({
      flow: flowOf(config),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "combo", combo: { button: "down" } },
      name: NAME,
    });
    if (plan.kind !== "changes") throw new Error(plan.kind);

    expect(plan.isTriggerNew).toBe(false);
    expect(plan.changes).toHaveLength(1);
    const result = applyAll(config, plan.changes) as { triggers: unknown[]; actions: unknown[] };
    expect(result.triggers).toHaveLength(1);
    expect(result.actions[1]).toMatchObject({
      if: [
        { condition: "trigger", id: "Remote" },
        { attribute: "button", state: "down" },
      ],
    });
  });

  it("gives a found trigger without an ID one, free among the flow's other IDs", () => {
    const config = {
      triggers: [
        { trigger: "time", at: "07:00", id: "Living room dimmer · press_release" },
        trigger(),
      ],
      actions: [],
    };
    const plan = planEventCheck({
      flow: flowOf(config),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "combo", combo: { button: "up" } },
      name: NAME,
    });
    if (plan.kind !== "changes") throw new Error(plan.kind);

    expect(plan.changes[0]).toEqual({
      type: "set",
      path: ["triggers", 1, "id"],
      value: "Living room dimmer · press_release 2",
    });
  });

  it("checks a pair (a dial's direction and speed) in one Wenn / Dann", () => {
    const plan = planEventCheck({
      flow: flowOf({}),
      entityId: ENTITY,
      eventType: "dial_rotate",
      check: { kind: "combo", combo: { direction: "right", speed: "step" } },
      name: NAME,
    });
    if (plan.kind !== "changes") throw new Error(plan.kind);

    const insert = plan.changes.at(-1) as { item: { if: unknown[] } };
    expect(insert.item.if).toEqual([
      { condition: "trigger", id: "Living room dimmer · dial_rotate" },
      { condition: "state", entity_id: ENTITY, attribute: "direction", state: "right" },
      { condition: "state", entity_id: ENTITY, attribute: "speed", state: "step" },
    ]);
  });

  it("leaves a value to type in empty, so the block says it is missing", () => {
    const plan = planEventCheck({
      flow: flowOf({}),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "later", keys: ["button"] },
      name: NAME,
    });
    if (plan.kind !== "changes") throw new Error(plan.kind);

    const insert = plan.changes.at(-1) as { item: { if: unknown[] } };
    expect(insert.item.if[1]).toEqual({
      condition: "state",
      entity_id: ENTITY,
      attribute: "button",
      state: "",
    });
  });

  it("finds the same check in Dann, also nested, and adds nothing", () => {
    const check = {
      if: [
        { condition: "trigger", id: ["Remote"] },
        { condition: "state", entity_id: ENTITY, attribute: "button", state: "up" },
      ],
      // oxlint-disable-next-line unicorn/no-thenable
      then: [],
    };
    const flow = flowOf({ triggers: [trigger({ id: "Remote" })] });
    flow.actions = [
      block({
        id: "actions.0",
        listPath: ["actions"],
        index: 0,
        raw: { sequence: [check] },
        branches: [
          {
            label: "",
            add: [],
            blocks: [
              block({ id: "actions.0.sequence.0", listPath: ["actions"], index: 0, raw: check }),
            ],
          },
        ],
      }),
    ];

    const plan = planEventCheck({
      flow,
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "combo", combo: { button: "up" } },
      name: NAME,
    });

    expect(plan).toEqual({ kind: "exists", blockId: "actions.0.sequence.0", isTrigger: false });
    expect(checksOf({ actions: flow.actions, triggerId: "Remote", entityId: ENTITY })).toEqual([
      { blockId: "actions.0.sequence.0", combo: { button: "up" } },
    ]);
  });

  it("for every value adds only the trigger, once per kind", () => {
    const empty = planEventCheck({
      flow: flowOf({}),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "every" },
      name: NAME,
    });
    const again = planEventCheck({
      flow: flowOf({ triggers: [trigger()] }),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "every" },
      name: NAME,
    });

    expect(empty).toEqual({
      kind: "changes",
      changes: [{ type: "insert", listPath: ["triggers"], item: trigger() }],
      flashId: "triggers.0",
      isTriggerNew: true,
    });
    expect(again).toEqual({ kind: "exists", blockId: "triggers.0", isTrigger: true });
  });

  it("takes a trigger of another entity or with two kinds for none of its own", () => {
    const other = { ...trigger(), target: { entity_id: "event.other" }, id: "Other" };
    const two = { ...trigger(), options: { event_type: ["press", "press_release"] }, id: "Two" };
    const plan = planEventCheck({
      flow: flowOf({ triggers: [other, two] }),
      entityId: ENTITY,
      eventType: "press_release",
      check: { kind: "combo", combo: { button: "up" } },
      name: NAME,
    });

    expect(plan.kind === "changes" && plan.isTriggerNew).toBe(true);
  });
});

describe("triggerIdOf", () => {
  it("is the ID of a trigger, and nothing for none, an empty one or something else", () => {
    expect(triggerIdOf({ trigger: "event", id: "button_up" })).toBe("button_up");
    expect(triggerIdOf({ trigger: "event" })).toBeNull();
    expect(triggerIdOf({ trigger: "event", id: "" })).toBeNull();
    expect(triggerIdOf({ trigger: "event", id: 3 })).toBeNull();
    expect(triggerIdOf(undefined)).toBeNull();
  });
});
