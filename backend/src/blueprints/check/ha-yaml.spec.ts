import { GATE_PROBLEM } from "../../core/blueprints/blueprintFormat";
import { readHaYaml } from "./ha-yaml";

function tree(text: string): unknown {
  const result = readHaYaml(text);
  if (!result.isOk) throw new Error(`refused: ${result.problem.code}`);
  return result.tree;
}

function problem(text: string): string {
  const result = readHaYaml(text);
  return result.isOk ? "ok" : result.problem.code;
}

describe("readHaYaml", () => {
  it("resolves plain values like PyYAML (HA)", () => {
    expect(
      tree(
        [
          "a: y",
          "b: n",
          "c: yes",
          "d: Off",
          "e: 0123",
          "f: 089",
          "g: 1:30",
          "h: 00:00:15",
          "i: 07:00",
          "j: 1e5",
          "k: 1.5e3",
          "l: 1.5e+3",
          "m: 0x1F",
          "n: .",
          "o: 1.",
          "p: ~",
          "q: '0123'",
          "",
        ].join("\n"),
      ),
    ).toEqual({
      a: "y",
      b: "n",
      c: true,
      d: false,
      e: 83,
      f: "089",
      g: 90,
      h: "00:00:15",
      i: "07:00",
      j: "1e5",
      k: "1.5e3",
      l: 1500,
      m: 31,
      n: ".",
      o: 1,
      p: null,
      q: "0123",
    });
  });

  it("turns !input into an input reference", () => {
    expect(tree("entity_id: !input motion\n")).toEqual({ entity_id: { "!input": "motion" } });
  });

  it("keeps no line break of a block scalar that ends the file without one", () => {
    expect(tree("a: |\n  line")).toEqual({ a: "line" });
    expect(tree("a: |\n  line\n")).toEqual({ a: "line\n" });
  });

  it("refuses every other tag, also standard ones", () => {
    for (const text of [
      "a: !secret password\n",
      "a: !include other.yaml\n",
      "a: !env_var HOME\n",
      "a: !!str 12\n",
      "a: !!binary aGFsbG8=\n",
      "a: !input\n  x: 1\n",
      "%TAG !e! tag:example.com,2000:\n---\na: !e!x 1\n",
    ]) {
      expect(problem(text)).toBe(GATE_PROBLEM.forbiddenTag);
    }
  });

  it("refuses a %TAG directive that redefines !input", () => {
    expect(problem("%TAG ! tag:example.com,2000:\n---\na: !input x\n")).toBe(
      GATE_PROBLEM.forbiddenTag,
    );
  });

  it("refuses a key twice in one mapping, with the line", () => {
    const result = readHaYaml("a: 1\nb: 2\na: 3\n");
    expect(result).toEqual({
      isOk: false,
      problem: { code: GATE_PROBLEM.duplicateKey, path: "", params: { line: 3, column: 1 } },
    });
  });

  it("refuses broken YAML and several documents without quoting the text", () => {
    const broken = readHaYaml("a: [1, 2\nb: secret-value\n");
    expect(broken.isOk).toBe(false);
    expect(JSON.stringify(broken)).not.toContain("secret-value");
    expect(problem("a: 1\n---\nb: 2\n")).toBe(GATE_PROBLEM.unreadable);
    expect(problem("? [a]\n: 1\n")).toBe(GATE_PROBLEM.unreadable);
  });

  it("takes anchors and aliases as real blueprints use them", () => {
    expect(tree("a: &x\n  b: 1\nc: *x\nd:\n  <<: *x\n  e: 2\n")).toEqual({
      a: { b: 1 },
      c: { b: 1 },
      d: { b: 1, e: 2 },
    });
  });

  it("refuses an alias bomb", () => {
    const lines = ["a0: &a0 [x, x, x, x, x, x, x, x, x, x]"];
    for (let i = 1; i < 12; i += 1) {
      const previous = `*a${i - 1}`;
      lines.push(`a${i}: &a${i} [${Array(10).fill(previous).join(", ")}]`);
    }
    expect(problem(lines.join("\n") + "\n")).toBe(GATE_PROBLEM.tooManyAliases);
  });

  it("refuses an alias without its anchor", () => {
    expect(problem("a: *nothing\n")).toBe(GATE_PROBLEM.unreadable);
  });

  it("refuses YAML 1.2 rules by directive", () => {
    expect(problem("%YAML 1.2\n---\na: 1\n")).toBe(GATE_PROBLEM.unreadable);
    expect(tree("%YAML 1.1\n---\na: y\n")).toEqual({ a: "y" });
  });
});
