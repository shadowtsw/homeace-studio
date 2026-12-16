import { readFileSync } from "node:fs";
import { join } from "node:path";

import { GATE_PROBLEM } from "../../core/blueprints/import/blueprintFormat";
import { HA_UNSAFE_TEXT } from "../../core/blueprints/recipe/yamlWriter";
import { checkBlueprintText } from "./blueprint-check";
import * as haYaml from "./ha-yaml";
import { runCheckInWorker } from "./run-in-worker";

const MOTION_LIGHT = readFileSync(join(__dirname, "__fixtures__", "motion-light.yaml"), "utf8");
/**
 * The worker loads the TypeScript sources through ts-node here, which takes a while: about 3 s
 * alone, over 30 s once in an image build that shared its CPU (08.12.). Only a guard against a
 * worker that hangs; the limit the app uses is tested with `timeoutMs: 1` below.
 */
const WORKER_TEST_TIMEOUT_MS = 120_000;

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

  it("refuses a written text over 1 MB before reading it back", () => {
    // 720 KB of escapes become more than 2 MB written: refused without the slow second read
    const variables = Array.from(
      { length: 4 },
      (_, index) => `  v${index}: "${"\\N".repeat(90_000)}"`,
    ).join("\n");
    const text = MOTION_LIGHT.replace("triggers:", `variables:\n${variables}\ntriggers:`);
    const read = jest.spyOn(haYaml, "readHaYaml");
    try {
      const result = checkBlueprintText(text);
      expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.tooLarge }] });
      expect(read).toHaveBeenCalledTimes(1);
    } finally {
      read.mockRestore();
    }
  });

  it("refuses what the gate refuses", () => {
    const result = checkBlueprintText(MOTION_LIGHT.replace("triggers:", "unknown: 1\ntriggers:"));
    expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.unknownKey }] });
  });

  it("writes line breaks HA's YAML knows and the yaml library does not as escapes", () => {
    // \N, \L and \P are NEL, LS and PS: PyYAML breaks lines there, so raw in a block they would
    // hand HA new keys and its own tags
    for (const escape of ["\\N", "\\L", "\\P"]) {
      const hidden = [
        `alias: "first\\nsecond${escape}    data:${escape}      token: !env_var SUPERVISOR_TOKEN`,
        `${escape}      file: !include_dir_named ."`,
      ].join("");
      const text = MOTION_LIGHT.replace(
        "  - delay: !input wait",
        `  - delay: !input wait\n    ${hidden}`,
      );
      const result = checkBlueprintText(text);
      if (!result.isOk) throw new Error(JSON.stringify(result.problems));

      expect(HA_UNSAFE_TEXT.test(result.yaml)).toBe(false);
      expect(result.yaml.split(/\r\n?|[\n\u0085\u2028\u2029]/)).toEqual(result.yaml.split("\n"));
      expect(result.yaml).not.toMatch(/^\s*token: !env_var/m);
      expect(result.yaml).toMatch(/alias: "first\\nsecond\\u(0085|2028|2029) {4}data:/);
    }
  });

  it("refuses those line breaks raw in the text", () => {
    const raw = MOTION_LIGHT.replace(
      "  - delay: !input wait",
      '  - delay: !input wait\n    alias: "a\u0085b"',
    );
    expect(checkBlueprintText(raw)).toMatchObject({
      isOk: false,
      problems: [{ code: GATE_PROBLEM.unreadable }],
    });
  });

  it("lists the actions the flow calls, the powerful ones first", () => {
    const text = MOTION_LIGHT.replace(
      "  - delay: !input wait",
      "  - delay: !input wait\n  - action: Hassio.addon_stdin\n    data: { addon: x, input: y }",
    );
    const result = checkBlueprintText(text);
    if (!result.isOk) throw new Error(JSON.stringify(result.problems));
    expect(result.actions).toEqual({
      actions: [
        {
          action: "hassio.addon_stdin",
          source: "fixed",
          isPowerful: true,
          count: 1,
          paths: ["actions.2"],
          inputs: [],
        },
        {
          action: "light.turn_on",
          source: "fixed",
          isPowerful: false,
          count: 1,
          paths: ["actions.0"],
          inputs: [],
        },
      ],
      hiddenCount: 0,
    });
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

  it(
    "reads a YAML value in the worker",
    async () => {
      const result = await runCheckInWorker({
        request: { yamlValue: "monday:\n  - from: '06:00'\n    to: 21.5\n" },
        timeoutMs: WORKER_TEST_TIMEOUT_MS,
      });
      expect(result).toEqual({ isOk: true, value: { monday: [{ from: "06:00", to: 21.5 }] } });
    },
    WORKER_TEST_TIMEOUT_MS,
  );

  it(
    "writes line breaks in a recipe's texts as escapes",
    async () => {
      const checked = checkBlueprintText(MOTION_LIGHT);
      if (!checked.isOk) throw new Error("fixture refused");
      const recipe = { ...checked.recipe, name: "a\u2028b: !secret x" };

      const result = await runCheckInWorker({
        request: { recipe },
        timeoutMs: WORKER_TEST_TIMEOUT_MS,
      });
      if (!result.isOk || !("yaml" in result)) throw new Error(JSON.stringify(result));
      expect(result.yaml).toContain('name: "a\\u2028b: !secret x"');
      expect(HA_UNSAFE_TEXT.test(result.yaml)).toBe(false);
    },
    WORKER_TEST_TIMEOUT_MS,
  );
});
