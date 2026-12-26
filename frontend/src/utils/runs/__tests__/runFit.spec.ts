import { describe, expect, it } from "vitest";

import type { Run, RunConfig } from "@/services/tracesService";

import { isSameBlocks, runFitOf } from "../runFit";

const runOf = (configAtRun: RunConfig) => ({ configAtRun }) as Run;
const fit = { isEdited: false, isCompared: true, isLoading: false };

/** Whether a run goes onto the blocks shown now (0.17.3): better no mark than a wrong one. */
describe("runFitOf", () => {
  it("takes the backend's word only for the flow it compared the run with", () => {
    expect(runFitOf({ ...fit, run: runOf("current") })).toBe("current");
    expect(runFitOf({ ...fit, run: runOf("older") })).toBe("older");
    expect(runFitOf({ ...fit, run: runOf("unknown") })).toBe("unknown");
  });

  it("puts no run on unsaved edits of the blocks, whatever the backend said", () => {
    expect(runFitOf({ ...fit, isEdited: true, run: runOf("current") })).toBe("unsaved");
  });

  it("waits for the runs while they were compared with another flow and are read again", () => {
    const other = { ...fit, isCompared: false };

    expect(runFitOf({ ...other, isLoading: true, run: runOf("current") })).toBe("rereading");
    // Nothing read any more: the flow shown is not the one the run was found to have run
    expect(runFitOf({ ...other, run: runOf("current") })).toBe("older");
    expect(runFitOf({ ...other, run: runOf("unknown") })).toBe("unknown");
  });
});

describe("isSameBlocks", () => {
  const flow = {
    alias: "Hall",
    triggers: [{ trigger: "state", entity_id: "binary_sensor.hall" }],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.hall" } }],
  };

  it("leaves the head out and the order of keys aside", () => {
    const renamed = { mode: "restart", actions: flow.actions, triggers: flow.triggers, alias: "x" };

    expect(isSameBlocks(flow, renamed)).toBe(true);
  });

  it("counts every block and value; another spelling of a key counts as a change", () => {
    const moved = { ...flow, actions: [{ action: "notify.notify" }, ...flow.actions] };
    const otherLight = {
      ...flow,
      actions: [{ action: "light.turn_on", target: { entity_id: "x" } }],
    };

    expect(isSameBlocks(flow, moved)).toBe(false);
    expect(isSameBlocks(flow, otherLight)).toBe(false);
    expect(isSameBlocks({ sequence: [] }, { sequence: [{ delay: 1 }] })).toBe(false);
    expect(isSameBlocks({ trigger: [] }, { triggers: [] })).toBe(false);
  });
});
