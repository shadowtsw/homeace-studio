import { describe, expect, it } from "vitest";

import type { Run, RunStep } from "@/services/tracesService";
import type { BlockSection, DisplayBlock, DisplayBranch, DisplayFlow } from "@/types/editor";

import { runStatesFor, tracePathOf } from "../runStates";

const block = (
  id: string,
  section: BlockSection,
  branches: DisplayBranch[] = [],
  isDisabled = false,
): DisplayBlock => ({ id, section, branches, isDisabled }) as DisplayBlock;
const branch = (blocks: DisplayBlock[]): DisplayBranch => ({ label: "", blocks, add: [] });

const step = (
  path: string,
  result: RunStep["result"] = null,
  error: string | null = null,
): RunStep => ({
  path,
  at: "2026-11-21T10:00:00Z",
  result,
  error,
});

const run = (steps: RunStep[], over: Partial<Run> = {}): Run => ({
  runId: "1",
  startedAt: "2026-11-21T10:00:00Z",
  finishedAt: "2026-11-21T10:00:01Z",
  result: "finished",
  lastStep: steps[steps.length - 1]?.path ?? null,
  error: null,
  start: {
    triggerIndex: 0,
    entityId: null,
    from: null,
    to: null,
    description: null,
    by: "trigger",
  },
  configAtRun: "current",
  steps,
  ...over,
});

const FLOW = {
  triggers: [block("triggers.0", "trigger"), block("triggers.1", "trigger")],
  conditions: [block("conditions.0", "condition"), block("conditions.1", "condition")],
  actions: [
    block("actions.0", "action"),
    block("actions.1", "action", [
      branch([block("actions.1.if.0", "condition")]),
      branch([block("actions.1.then.0", "action")]),
      branch([block("actions.1.else.0", "action")]),
    ]),
    block("actions.2", "action", [], true),
    block("actions.3", "action"),
  ],
} as unknown as DisplayFlow;

describe("runStatesFor: a password helper", () => {
  it("knows that the compared value is hidden, and takes no empty text for it", () => {
    const steps = [
      step("condition/0", { result: false }),
      step("condition/0/entity_id/0", { result: false, state: "", isStateHidden: true }),
    ];
    const state = runStatesFor({ run: run(steps), flow: FLOW }).get("conditions.0");

    expect(state).toMatchObject({
      status: "failed",
      value: null,
      wanted: null,
      isValueHidden: true,
    });
  });
});

describe("tracePathOf", () => {
  it("names the top level like HA and files if-conditions under 'condition'", () => {
    expect(tracePathOf("actions.1.then.0")).toBe("action/1/then/0");
    expect(tracePathOf("actions.1.if.0")).toBe("action/1/if/condition/0");
    expect(tracePathOf("sequence.2")).toBe("sequence/2");
    expect(tracePathOf("triggers.0")).toBe("trigger/0");
    // The conditions of a repeat, as HA files them
    expect(tracePathOf("actions.2.repeat.while.0")).toBe("action/2/repeat/while/0");
    expect(tracePathOf("actions.2.repeat.until.1.or.0")).toBe(
      "action/2/repeat/until/1/conditions/0",
    );
  });

  it("names the conditions of a short form like those of a long one", () => {
    expect(tracePathOf("conditions.0.or.1")).toBe("condition/0/conditions/1");
    expect(tracePathOf("conditions.0.condition.0")).toBe("condition/0/conditions/0");
    expect(tracePathOf("condition.0.and.0.not.1")).toBe("condition/0/conditions/0/conditions/1");
    expect(tracePathOf("actions.1.if.0.and.0")).toBe("action/1/if/condition/0/conditions/0");
    expect(tracePathOf("conditions.0.conditions.1")).toBe("condition/0/conditions/1");
  });
});

describe("runStatesFor", () => {
  it("follows a finished run through the branch that was taken", () => {
    const states = runStatesFor({
      run: run([
        step("trigger/0"),
        step("condition/0", { result: true }),
        step("condition/1", { result: true }),
        step("condition/1/entity_id/0", { result: true, state: "off", wanted_state: "off" }),
        step("action/0", { params: {} }),
        step("action/1", { choice: "else" }),
        step("action/1/if/condition/0", { result: false }),
        step("action/1/else/0", { delay: 900, done: true }),
        step("action/3", { params: {} }),
      ]),
      flow: FLOW,
    });
    const status = (id: string) => states.get(id)?.status;

    expect([status("triggers.0"), status("triggers.1")]).toEqual(["fired", "notFired"]);
    expect(states.get("conditions.1")).toMatchObject({
      status: "passed",
      value: "off",
      wanted: "off",
    });
    expect(status("actions.1.if.0")).toBe("failed");
    expect(status("actions.1.then.0")).toBe("notTaken");
    expect(states.get("actions.1.else.0")).toMatchObject({ status: "done", delaySeconds: 900 });
    expect(status("actions.2")).toBe("disabled");
    expect(status("actions.3")).toBe("done");
  });

  it("marks where a run stopped: a failed condition, an error, a running or interrupted step", () => {
    const failed = runStatesFor({
      run: run([step("trigger/0"), step("condition/0", { result: false })], {
        result: "conditionsFailed",
      }),
      flow: FLOW,
    });
    expect(failed.get("conditions.0")?.status).toBe("failed");
    expect(failed.get("conditions.1")?.status).toBe("notReached");
    expect(failed.get("actions.0")?.status).toBe("notReached");

    const broken = runStatesFor({
      run: run([step("trigger/0"), step("action/0", null, "Entity switch.x is unavailable")], {
        result: "error",
      }),
      flow: FLOW,
    });
    expect(broken.get("actions.0")).toMatchObject({
      status: "error",
      error: "Entity switch.x is unavailable",
    });

    const running = runStatesFor({
      run: run([step("trigger/0"), step("action/0")], { result: "running" }),
      flow: FLOW,
    });
    expect(running.get("actions.0")?.status).toBe("running");

    const cancelled = runStatesFor({
      run: run([step("trigger/0"), step("action/0")], { result: "cancelled" }),
      flow: FLOW,
    });
    expect(cancelled.get("actions.0")?.status).toBe("interrupted");
  });

  it("knows whose state a condition looked at, to say it in HA's words", () => {
    const withRaw = (id: string, raw: Record<string, unknown>): DisplayBlock => ({
      ...block(id, "condition"),
      raw,
    });
    const flow = {
      triggers: [],
      conditions: [
        withRaw("conditions.0", { condition: "state", entity_id: "sun.sun", state: "x" }),
        withRaw("conditions.1", {
          condition: "state",
          entity_id: ["light.a", "binary_sensor.b"],
          state: "on",
        }),
        withRaw("conditions.2", {
          condition: "state",
          entity_id: "climate.c",
          attribute: "fan_mode",
          state: "high",
        }),
        withRaw("conditions.3", { condition: "light.is_on", target: { entity_id: "light.a" } }),
      ],
      actions: [],
    } as unknown as DisplayFlow;
    const found = { result: false, state: "off", wanted_state: "on" };
    const states = runStatesFor({
      run: run([
        step("condition/0", { result: false }),
        step("condition/0/entity_id/0", found),
        step("condition/1", { result: false }),
        step("condition/1/entity_id/0", { result: true }),
        step("condition/1/entity_id/1", found),
        step("condition/2", { result: false }),
        step("condition/2/entity_id/0", found),
        step("condition/3", { result: false }),
      ]),
      flow,
    });
    const of = (id: string) => states.get(id)?.of;

    expect(of("conditions.0")).toEqual({ entityIds: ["sun.sun"] });
    expect(of("conditions.1")).toEqual({ entityIds: ["binary_sensor.b"] });
    expect(of("conditions.2")).toEqual({ entityIds: ["climate.c"], attribute: "fan_mode" });
    expect(of("conditions.3")).toBeNull();
  });

  it("reads numeric conditions as a comparison", () => {
    const states = runStatesFor({
      run: run([
        step("action/1", { choice: "then" }),
        step("action/1/if/condition/0", { result: true }),
        step("action/1/if/condition/0/entity_id/0", {
          result: true,
          state: 14,
          wanted_state_below: 20,
        }),
      ]),
      flow: FLOW,
    });

    expect(states.get("actions.1.if.0")).toMatchObject({ value: "14", wanted: "< 20" });
    expect(states.get("actions.1.else.0")?.status).toBe("notTaken");
  });
});

describe('runStatesFor: the triggers of a "Warten bis" (shapes read from HA 2025.8.0 and 2026.12.2)', () => {
  // Wait for a, a list of b and c, or d (HA counts a = 0, b = 1, c = 2, d = 3); then one action
  const WAIT_FLOW = {
    triggers: [block("triggers.0", "trigger")],
    conditions: [],
    actions: [
      block("actions.0", "action", [
        branch([
          block("actions.0.wait_for_trigger.0", "trigger"),
          block("actions.0.wait_for_trigger.1", "trigger", [
            branch([
              block("actions.0.wait_for_trigger.1.triggers.0", "trigger"),
              block("actions.0.wait_for_trigger.1.triggers.1", "trigger"),
            ]),
          ]),
          block("actions.0.wait_for_trigger.2", "trigger"),
        ]),
      ]),
      block("actions.1", "action"),
    ],
  } as unknown as DisplayFlow;
  const A = "actions.0.wait_for_trigger.0";
  const LIST = "actions.0.wait_for_trigger.1";
  const B = "actions.0.wait_for_trigger.1.triggers.0";
  const C = "actions.0.wait_for_trigger.1.triggers.1";
  const D = "actions.0.wait_for_trigger.2";

  /** HA's wait step: the trigger it waited for (as HA sends it, trimmed), or null. */
  const waitStep = (trigger: Record<string, unknown> | null, extra: Record<string, unknown> = {}) =>
    step("action/0", {
      wait: { remaining: trigger ? 279.49 : 0, completed: trigger !== null, trigger },
      ...extra,
    });
  const statuses = (states: Map<string, { status: string }>) =>
    [A, LIST, B, C, D].map((id) => states.get(id)?.status);

  it("marks the trigger HA waited for as fired, the others as not, also inside a list", () => {
    const fired = { id: "2", idx: "2", platform: "state", entity_id: "input_boolean.c" };
    const states = runStatesFor({
      run: run([step("trigger/0"), waitStep(fired), step("action/1", {})]),
      flow: WAIT_FLOW,
    });

    expect(statuses(states)).toEqual(["notFired", "fired", "notFired", "fired", "notFired"]);
    expect(states.get("actions.0")?.status).toBe("done");
  });

  it("counts by HA's number, not by an own ID", () => {
    const fired = { id: "mine", idx: "3", platform: "state", entity_id: "input_boolean.d" };
    const states = runStatesFor({
      run: run([waitStep(fired), step("action/1", {})]),
      flow: WAIT_FLOW,
    });

    expect(statuses(states)).toEqual(["notFired", "notFired", "notFired", "notFired", "fired"]);
  });

  it("marks no trigger as fired when the time ran out, with or without going on", () => {
    const goesOn = runStatesFor({
      run: run([waitStep(null), step("action/1", {})]),
      flow: WAIT_FLOW,
    });
    const stops = runStatesFor({
      run: run([step("action/0", waitStep(null, { timeout: true }).result, "TimeoutError")], {
        result: "stopped",
      }),
      flow: WAIT_FLOW,
    });

    expect(statuses(goesOn)).toEqual(Array(5).fill("notFired"));
    expect(statuses(stops)).toEqual(Array(5).fill("notFired"));
  });

  it("lets every trigger wait while the run waits there, and none after it was stopped", () => {
    const waiting = runStatesFor({
      run: run([step("action/0", { wait: { remaining: 300, completed: false, trigger: null } })], {
        result: "running",
        finishedAt: null,
      }),
      flow: WAIT_FLOW,
    });
    const cancelled = runStatesFor({
      run: run([step("action/0", { wait: { remaining: 300, completed: false, trigger: null } })], {
        result: "cancelled",
      }),
      flow: WAIT_FLOW,
    });

    expect(statuses(waiting)).toEqual(Array(5).fill("running"));
    expect(statuses(cancelled)).toEqual(Array(5).fill("notFired"));
  });

  it("reads a single trigger (no list) and a wait inside a branch the same way", () => {
    const flow = {
      triggers: [],
      conditions: [],
      actions: [
        block("actions.0", "action", [
          branch([block("actions.0.if.0", "condition")]),
          branch([
            block("actions.0.then.0", "action", [
              branch([block("actions.0.then.0.wait_for_trigger.0", "trigger")]),
            ]),
          ]),
        ]),
      ],
    } as unknown as DisplayFlow;
    const states = runStatesFor({
      run: run([
        step("action/0", { choice: "then" }),
        step("action/0/if", { result: true }),
        step("action/0/then/0", {
          wait: { remaining: 279.68, completed: true, trigger: { id: "0", idx: "0" } },
        }),
      ]),
      flow,
    });

    expect(states.get("actions.0.then.0.wait_for_trigger.0")?.status).toBe("fired");
  });

  it("leaves the triggers of a wait the run never reached as not reached", () => {
    const states = runStatesFor({ run: run([step("trigger/0")]), flow: WAIT_FLOW });

    expect(statuses(states)).toEqual(Array(5).fill("notReached"));
  });
});

describe("runStatesFor: the lists of a wait (HA 2027.1)", () => {
  const COMPLETE = "actions.0.on_complete.0";
  const TIMEOUT = "actions.0.on_timeout.0";
  const wait = {
    ...block("actions.0", "action", [
      branch([block("actions.0.wait_for_trigger.0", "trigger")]),
      branch([block(COMPLETE, "action")]),
      branch([block(TIMEOUT, "action")]),
    ]),
    raw: { wait_for_trigger: [{}], timeout: 5, on_complete: [{}], on_timeout: [{}] },
  };
  const flow = { triggers: [], conditions: [], actions: [wait] } as unknown as DisplayFlow;
  const came = { wait: { completed: true, trigger: { idx: "0", id: "0" } } };
  const notCome = { wait: { completed: false, remaining: 0, trigger: null } };
  const waiting = { wait: { completed: false, remaining: 4.2, trigger: null } };
  const statusOf = (steps: RunStep[], over: Partial<Run> = {}) => {
    const states = runStatesFor({ run: run(steps, over), flow });
    return {
      wait: states.get("actions.0")?.choice,
      complete: states.get(COMPLETE)?.status,
      timeout: states.get(TIMEOUT)?.status,
    };
  };

  it("shows the step after the time ran out as done and the other list as not taken", () => {
    expect(statusOf([step("action/0", notCome), step("action/0/on_timeout/0", {})])).toEqual({
      wait: "on_timeout",
      complete: "notTaken",
      timeout: "done",
    });
  });

  it("shows the step after it came as done and the other list as not taken", () => {
    expect(statusOf([step("action/0", came), step("action/0/on_complete/0", {})])).toEqual({
      wait: "on_complete",
      complete: "done",
      timeout: "notTaken",
    });
    // A wait for a template has no trigger, only `completed`
    expect(statusOf([step("action/0", { wait: { completed: true, trigger: null } })]).timeout).toBe(
      "notTaken",
    );
  });

  it("rules out neither while the run waits, nor when it was stopped there", () => {
    for (const result of ["running", "cancelled"] as const) {
      expect(statusOf([step("action/0", waiting)], { result })).toEqual({
        wait: null,
        complete: "notReached",
        timeout: "notReached",
      });
    }
  });

  it("does not say the time ran out while it waits beside a branch that went on", () => {
    expect(statusOf([step("action/0", waiting), step("action/1", {})])).toEqual({
      wait: null,
      complete: "notReached",
      timeout: "notReached",
    });
  });

  it("keeps the other list as not taken when a step in the one that ran failed", () => {
    const states = statusOf([
      step("action/0", came, "Service not found"),
      step("action/0/on_complete/0", {}, "Service not found"),
    ]);
    expect([states.complete, states.timeout]).toEqual(["error", "notTaken"]);
  });

  it("says nothing of a branch at a wait without lists", () => {
    const plain = { ...wait, branches: wait.branches.slice(0, 1), raw: { wait_for_trigger: [{}] } };
    const states = runStatesFor({
      run: run([step("action/0", notCome), step("action/1", {})]),
      flow: { ...flow, actions: [plain] } as unknown as DisplayFlow,
    });

    expect(states.get("actions.0")).toMatchObject({ status: "done", choice: null });
  });
});
