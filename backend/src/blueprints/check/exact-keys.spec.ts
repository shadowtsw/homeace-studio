import { GATE_PROBLEM } from "../../core/blueprints/import/blueprintFormat";
import { checkBlueprintText, checkYamlValue } from "./blueprint-check";

/** A blueprint with these lines at the end (0.18, Fund 177). */
function textWith(lines: string[]): string {
  return [
    "blueprint:",
    "  name: LED by level",
    "  domain: automation",
    "  input:",
    "    light:",
    "      selector: { entity: {} }",
    ...lines,
    "actions:",
    "  - action: light.turn_on",
    "    target: { entity_id: !input light }",
    "",
  ].join("\n");
}

function yamlOf(text: string): string {
  const check = checkBlueprintText(text);
  if (!check.isOk) throw new Error(JSON.stringify(check.problems));
  return check.yaml;
}

function problemOf(text: string): unknown {
  const check = checkBlueprintText(text);
  return check.isOk ? "ok" : check.problems[0];
}

describe("keys that are no text for HA", () => {
  const LEVELS = ["variables:", "  levels:", "    0: 5", "    10: 6", "    '20': 7"];

  it("writes a number as a number and a text as a text", () => {
    const yaml = yamlOf(textWith(LEVELS));
    for (const line of ["0: 5", "10: 6", '"20": 7']) expect(yaml).toContain(`\n    ${line}\n`);
    // Fetched again, HomeAce's own text stays as it is
    expect(yamlOf(yaml)).toBe(yaml);
  });

  it("keeps the text HA reads the key from", () => {
    const keys = ["on: 1", "No: 2", "1.5: 3", "-1: 4", "1:30: 5", "0x1F: 6", "~: 7"];
    const yaml = yamlOf(textWith(["variables:", "  map:", ...keys.map((key) => `    ${key}`)]));
    const written = ["on: 1", "No: 2", "1.5: 3", "-1: 4", "1:30: 5", "0x1F: 6", "null: 7"];
    expect(yaml).toContain(`\n  map:\n${written.map((key) => `    ${key}`).join("\n")}\n`);
  });

  it("shows the same recipe as before", () => {
    const check = checkBlueprintText(textWith(LEVELS));
    expect(check.isOk && check.recipe.flow.variables).toEqual({
      levels: { "0": 5, "10": 6, "20": 7 },
    });
  });

  it("refuses a number beside the same text and names the line", () => {
    const text = textWith(["variables:", "  levels:", "    1: 5", '    "1": 6']);
    expect(problemOf(text)).toEqual({
      code: GATE_PROBLEM.keyNotText,
      path: "",
      params: { line: 10, column: 5 },
    });
  });

  it("refuses a key it cannot write again and names the line", () => {
    const line = { line: 9 };
    for (const key of ["2024-01-01", "&a 1", "!input light"]) {
      const text = textWith(["variables:", "  levels:", `    ${key}: 5`]);
      expect(problemOf(text)).toMatchObject({ code: GATE_PROBLEM.keyNotText, params: line });
    }
    const marked = textWith(["variables:", "  levels:", '    "!key 1": 5', "    2: 6"]);
    expect(problemOf(marked)).toMatchObject({ code: GATE_PROBLEM.keyNotText, params: line });
  });

  it("takes keys of a merged mapping over", () => {
    const text = textWith([
      "variables:",
      "  first: &base { 1: 5 }",
      "  second:",
      "    <<: *base",
      "    2: 6",
    ]);
    const yaml = yamlOf(text);
    expect(yaml).toContain("  first:\n    1: 5\n");
    expect(yaml).toMatch(/ {2}second:\n(?: {4}[12]: [56]\n){2}/);
  });

  it("reads a value typed as YAML as before", () => {
    expect(checkYamlValue("1: a\n2: b\n")).toEqual({ isOk: true, value: { "1": "a", "2": "b" } });
  });
});

describe("the order of variables", () => {
  it("stays the author's when an ingredient is read below another variable", () => {
    const lines = ["variables:", "  base: 20", "  lamp: !input light", '  next: "{{ base }}"'];
    expect(yamlOf(textWith(lines))).toContain(
      'variables:\n  base: 20\n  lamp: !input light\n  next: "{{ base }}"\n',
    );
  });
});
