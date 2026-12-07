import { MAX_VALUE_DEPTH, MAX_VALUE_NODES, VALUES_PROBLEM, cleanValues } from "./blueprint-values";

const KEYS = ["motion", "light", "wait"];

describe("cleanValues", () => {
  it("copies the values of known inputs and leaves empty ones out", () => {
    const values = {
      motion: "binary_sensor.terrace_motion",
      light: { entity_id: ["light.terrace"] },
      wait: null,
    };

    const result = cleanValues({ values, keys: KEYS });

    expect(result).toEqual({
      isOk: true,
      values: { motion: "binary_sensor.terrace_motion", light: { entity_id: ["light.terrace"] } },
    });
    if (result.isOk) expect(result.values.light).not.toBe(values.light);
  });

  it("refuses a key the blueprint has no input for", () => {
    expect(cleanValues({ values: { door: "x" }, keys: KEYS })).toEqual({
      isOk: false,
      problem: VALUES_PROBLEM.unknownInput,
      input: "door",
    });
  });

  it("refuses an !input key and keys that reach the prototype, at any depth", () => {
    const inputTag = { light: { target: { "!input": "motion" } } };
    const proto = JSON.parse('{"light": {"__proto__": {"polluted": true}}}') as unknown;

    expect(cleanValues({ values: inputTag, keys: KEYS })).toMatchObject({
      isOk: false,
      problem: VALUES_PROBLEM.notPlain,
    });
    expect(cleanValues({ values: proto, keys: KEYS })).toMatchObject({
      isOk: false,
      problem: VALUES_PROBLEM.notPlain,
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("refuses values that are no plain JSON", () => {
    for (const value of [Number.NaN, Infinity, new Date(), () => 1]) {
      expect(cleanValues({ values: { wait: value }, keys: KEYS })).toMatchObject({ isOk: false });
    }
    expect(cleanValues({ values: ["motion"], keys: KEYS })).toEqual({
      isOk: false,
      problem: VALUES_PROBLEM.notAnObject,
    });
  });

  it("refuses values that are too deep or too large", () => {
    let deep: unknown = "x";
    for (let level = 0; level <= MAX_VALUE_DEPTH; level++) deep = [deep];
    const many = Array.from({ length: MAX_VALUE_NODES + 1 }, () => 1);

    expect(cleanValues({ values: { light: deep }, keys: KEYS })).toMatchObject({
      problem: VALUES_PROBLEM.limit,
    });
    expect(cleanValues({ values: { light: many }, keys: KEYS })).toMatchObject({
      problem: VALUES_PROBLEM.limit,
    });
  });
});
