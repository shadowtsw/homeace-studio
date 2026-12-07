import { readFileSync } from "node:fs";
import { join } from "node:path";

import { GATE_PROBLEM } from "../../core/blueprints/blueprintFormat";
import { checkBlueprintText } from "./blueprint-check";
import { runCheckInWorker } from "./run-in-worker";

const MOTION_LIGHT = readFileSync(join(__dirname, "__fixtures__", "motion-light.yaml"), "utf8");
/** The worker loads the TypeScript sources through ts-node here, which takes a while. */
const WORKER_TEST_TIMEOUT_MS = 30_000;

describe("checkBlueprintText", () => {
  it("gives the recipe and the YAML HomeAce writes, without the original's comments", () => {
    const result = checkBlueprintText(MOTION_LIGHT);
    if (!result.isOk) throw new Error(JSON.stringify(result.problems));

    expect(result.recipe.ingredients.map((item) => item.key)).toEqual(["motion", "light", "wait"]);
    expect(result.text.name).not.toContain("<b>");
    expect(result.yaml).not.toContain("comments never reach HA");
    expect(result.yaml).toContain("entity_id: !input motion");
  });

  it("refuses a file over 1 MB before reading it", () => {
    const result = checkBlueprintText("a: " + "x".repeat(1_100_000));
    expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.tooLarge }] });
  });

  it("refuses what the gate refuses", () => {
    const result = checkBlueprintText(MOTION_LIGHT.replace("triggers:", "unknown: 1\ntriggers:"));
    expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.unknownKey }] });
  });
});

describe("runCheckInWorker", () => {
  it(
    "checks in a worker thread",
    async () => {
      const result = await runCheckInWorker({
        request: { text: MOTION_LIGHT },
        timeoutMs: WORKER_TEST_TIMEOUT_MS,
      });
      expect(result.isOk).toBe(true);
    },
    WORKER_TEST_TIMEOUT_MS,
  );

  it("ends the worker at the time limit and refuses the file", async () => {
    const failures: string[] = [];
    const result = await runCheckInWorker({
      request: { text: MOTION_LIGHT },
      timeoutMs: 1,
      onFailure: (failure) => failures.push(failure),
    });
    expect(result).toEqual({ isOk: false, problems: [{ code: GATE_PROBLEM.timeout, path: "" }] });
    expect(failures).toEqual(["timeout"]);
  });

  it(
    "checks a recipe through the same gate",
    async () => {
      const checked = checkBlueprintText(MOTION_LIGHT);
      if (!checked.isOk) throw new Error("fixture refused");
      const evil = {
        ...checked.recipe,
        flow: { ...checked.recipe.flow, shell_command: "rm -rf /" },
      };

      const result = await runCheckInWorker({
        request: { recipe: evil },
        timeoutMs: WORKER_TEST_TIMEOUT_MS,
      });
      expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.unknownKey }] });
    },
    WORKER_TEST_TIMEOUT_MS,
  );
});
