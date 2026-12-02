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
