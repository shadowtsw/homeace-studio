import { readFileSync } from "node:fs";
import { join } from "node:path";

import { runDryRunAsking } from "../core/dryrun/runDryRun";
import {
  answersFromTrace,
  clockAt,
  compareRun,
  enginePath,
  entityIdsOf,
  haErrorOf,
  inputFromTrace,
  isComparable,
  MISS_KIND,
  stepsByPath,
  triggerOf,
  type HaHistory,
  type HaRunTrace,
} from "./trace-replay";

/** Real traces from a throwaway HA 2026.12.0b2 (Werkzeuge/ha-tests/trace-muster.mjs, 28.11.). */
const FIXTURE = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__", "ha-traces.json"), "utf8"),
) as { traces: Record<"rich" | "failing", HaRunTrace[]>; history: HaHistory };

const [ABORTED, FINISHED] = FIXTURE.traces.rich as [HaRunTrace, HaRunTrace];
const [FAILED] = FIXTURE.traces.failing as [HaRunTrace];

async function replay(trace: HaRunTrace) {
  const steps = stepsByPath(trace);
  const input = inputFromTrace({ trace, history: FIXTURE.history, timeZone: "Europe/Berlin" });
  const result = await runDryRunAsking(input, (questions) =>
    Promise.resolve(answersFromTrace(questions, steps)),
  );
  return { steps, input, result, comparison: compareRun({ trace, result, steps }) };
}

describe("enginePath", () => {
  const config = FINISHED.config;

  it("turns HA's step paths into the engine's block paths", () => {
    expect(enginePath("condition/1/conditions/0", config)).toBe("conditions.1.conditions.0");
    expect(enginePath("action/0/if/condition/0", config)).toBe("actions.0.if.0");
    expect(enginePath("action/1/choose/1/sequence/0", config)).toBe(
      "actions.1.choose.1.sequence.0",
    );
    expect(enginePath("action/2/repeat/sequence/0", config)).toBe("actions.2.repeat.sequence.0");
    expect(enginePath("trigger/1", config)).toBe("triggers.1");
  });

  it("keeps the lists of a wait as they are (HA 2027.1)", () => {
    const wait = { wait_template: "{{ x }}", timeout: 5, on_timeout: { delay: 1 } };
    expect(enginePath("action/0/on_timeout/0", { actions: [wait] })).toBe("actions.0.on_timeout.0");
  });

  it("a single action as a branch of parallel has no sequence in the engine", () => {
    expect(enginePath("action/4/parallel/0/sequence/0", config)).toBe("actions.4.parallel.0");
    expect(enginePath("action/4/parallel/1/sequence/0", config)).toBe(
      "actions.4.parallel.1.sequence.0",
    );
  });

  it("leaves out steps without a block of their own", () => {
    expect(enginePath("condition/0/entity_id/0", config)).toBeNull();
    expect(enginePath("action/0/if", config)).toBeNull();
    expect(enginePath("action/1/choose/0", config)).toBeNull();
    expect(enginePath("trigger", config)).toBeNull();
  });

  it("follows the old key style", () => {
    const old = { trigger: [], condition: [], action: [] };
    expect(enginePath("action/0", old)).toBe("action.0");
    expect(enginePath("condition/0", old)).toBe("condition.0");
  });
});

describe("replaying real runs", () => {
  it("a finished run: every block the engine worked out matches HA", async () => {
    const { comparison, input } = await replay(FINISHED);

    expect(input.trigger).toEqual({ kind: "trigger", index: 0, entityId: "light.bed_light" });
    expect(comparison.misses).toEqual([]);
    expect(comparison.isHit).toBe(true);
    expect(comparison.blocks).toBeGreaterThan(15);
    expect(comparison.blocksHit).toBe(comparison.blocks);
  });

  it("a run ended by a condition action (HA: aborted)", async () => {
    const { comparison, result } = await replay(ABORTED);

    expect(result.outcome).toBe("stoppedByCondition");
    expect(comparison.misses).toEqual([]);
  });

  it("a run whose conditions failed", async () => {
    const { comparison, result } = await replay(FAILED);

    expect(result.outcome).toBe("conditionsFailed");
    expect(comparison.isHit).toBe(true);
  });

  it("the template and the templated option are answered from the trace, never counted", async () => {
    const { result, comparison } = await replay(FINISHED);

    expect(result.blocks["conditions.1.conditions.1"]?.isAnswered ?? false).toBe(false);
    expect(result.blocks["actions.1.choose.1.conditions.0"]?.isAnswered).toBe(true);
    expect(comparison.blocks).toBeLessThan(Object.keys(result.blocks).length);
  });

  it("finds a wrong engine result", async () => {
    const { steps, result } = await replay(FINISHED);
    const broken = structuredClone(result);
    const block = broken.blocks["conditions.0"];
    if (block) block.passed = false;

    const comparison = compareRun({ trace: FINISHED, result: broken, steps });
    expect(comparison.isHit).toBe(false);
    expect(comparison.misses).toContainEqual({
      path: "conditions.0",
      kind: MISS_KIND.passed,
      engine: "false",
      ha: "true",
    });
  });

  it("finds different calls", async () => {
    const { steps, result } = await replay(FINISHED);
    const broken = { ...result, calls: result.calls.slice(1) };

    expect(
      compareRun({ trace: FINISHED, result: broken, steps }).misses.map((miss) => miss.kind),
    ).toContain(MISS_KIND.calls);
  });
});

describe("errors HA recorded", () => {
  // From the owner's HA, 28.11.: the battery notification run by hand with test6.
  const FAILED_IN_HA: HaRunTrace = {
    ...FINISHED,
    script_execution: "aborted",
    trace: {
      trigger: [{ path: "trigger" }],
      "action/2": [{ path: "action/2", error: "Repeat 'for_each' must be a list of items" }],
    },
  };

  it("names the first step HA marked with an error", () => {
    expect(haErrorOf(FAILED_IN_HA)).toEqual({
      path: "action/2",
      error: "Repeat 'for_each' must be a list of items",
    });
    expect(haErrorOf(FINISHED)).toBeNull();
  });
});

describe("helpers", () => {
  it("skips runs that are still going or were never really run", () => {
    expect(isComparable(FINISHED)).toBe(true);
    expect(isComparable({ ...FINISHED, state: "running" })).toBe(false);
    expect(isComparable({ ...FINISHED, script_execution: "failed_single" })).toBe(false);
    expect(isComparable({ ...FINISHED, script_execution: "cancelled" })).toBe(false);
  });

  it("a run by hand checks conditions only when HA recorded them", () => {
    expect(triggerOf({ ...FINISHED, trace: { trigger: [], "action/0": [] } })).toEqual({
      kind: "manual",
      withConditions: false,
    });
  });

  it("the clock in the home's time zone", () => {
    expect(clockAt("2026-11-30T06:30:00Z", "Europe/Berlin")).toMatchObject({
      weekday: "mon",
      secondsOfDay: 7 * 3600 + 30 * 60,
    });
    expect(clockAt("kaputt", "Europe/Berlin")).toBeNull();
  });

  it("collects the entities a config names", () => {
    expect(entityIdsOf(FINISHED.config)).toEqual(
      expect.arrayContaining([
        "light.bed_light",
        "sensor.outside_temperature",
        "light.ceiling_lights",
      ]),
    );
  });
});
