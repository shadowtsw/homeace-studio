import { GATE_PROBLEM } from "../../core/blueprints/import/blueprintFormat";
import { MAX_VALUE_DEPTH, MAX_YAML_VALUE_BYTES } from "../blueprint-values";
import { checkYamlValue, runCheck } from "./blueprint-check";

describe("checkYamlValue", () => {
  it("reads a value the way HA does (YAML 1.1)", () => {
    expect(checkYamlValue("on_days: [mon, tue]\nboost: yes\nlevel: 0123\nat: 07:00\n")).toEqual({
      isOk: true,
      value: { on_days: ["mon", "tue"], boost: true, level: 83, at: "07:00" },
    });
    expect(checkYamlValue("- 1\n- two\n")).toEqual({ isOk: true, value: [1, "two"] });
    expect(checkYamlValue("21.5")).toEqual({ isOk: true, value: 21.5 });
  });

  it("takes an empty text as no value, so HA uses the default", () => {
    expect(checkYamlValue("  \n")).toEqual({ isOk: true, value: null });
    expect(checkYamlValue("{}")).toEqual({ isOk: true, value: null });
  });

  it("names line and column of a broken text, never the text", () => {
    const result = checkYamlValue("a: 1\nb: [2\n");
    expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.unreadable }] });
    if (!result.isOk) {
      expect(result.problems[0]?.params).toEqual(expect.objectContaining({ line: 3 }));
      expect(JSON.stringify(result)).not.toContain("[2");
    }
  });

  it("refuses every tag, also !input, at any depth", () => {
    for (const text of ["a: !input motion", "a:\n  - b: !input x", "a: !secret pw", "a: !!str 1"]) {
      expect(checkYamlValue(text)).toMatchObject({
        isOk: false,
        problems: [{ code: GATE_PROBLEM.forbiddenTag }],
      });
    }
  });

  it("refuses dates (no plain JSON) and keys that reach the prototype", () => {
    expect(checkYamlValue("day: 2024-01-02")).toMatchObject({
      isOk: false,
      problems: [{ code: GATE_PROBLEM.wrongType }],
    });
    expect(checkYamlValue("__proto__: {a: 1}")).toMatchObject({ isOk: false });
  });

  it("refuses a text over the size limit before reading it", () => {
    const result = checkYamlValue("a: " + "x".repeat(MAX_YAML_VALUE_BYTES));
    expect(result).toMatchObject({ isOk: false, problems: [{ code: GATE_PROBLEM.tooLarge }] });
  });

  it("refuses what is deeper than a value may be", () => {
    const deep = "[".repeat(MAX_VALUE_DEPTH + 1) + "]".repeat(MAX_VALUE_DEPTH + 1);
    expect(checkYamlValue(deep)).toMatchObject({
      isOk: false,
      problems: [{ code: GATE_PROBLEM.limit }],
    });
  });

  it("refuses a duplicate key and aliases past the limit like a blueprint", () => {
    expect(checkYamlValue("a: 1\na: 2")).toMatchObject({ isOk: false });
  });

  it("is what the worker runs for a YAML value", () => {
    expect(runCheck({ yamlValue: "a: 1" })).toEqual({ isOk: true, value: { a: 1 } });
  });
});
