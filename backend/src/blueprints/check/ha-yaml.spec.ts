import { GATE_PROBLEM, MAX_LINES, MAX_TREE_NODES } from "../../core/blueprints/blueprintFormat";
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

  it("refuses many anchors and aliases before parsing, and takes an input name in quotes", () => {
    // Each alias is looked up among all anchors before it: 15 000 ran past the time limit
    const many = Array.from(
      { length: 15_000 },
      (_, index) => `a${index}: &a${index} 1\nb${index}: *a${index}`,
    );
    const started = Date.now();
    expect(problem(`${many.join("\n")}\n`)).toBe(GATE_PROBLEM.tooManyAliases);
    expect(Date.now() - started).toBeLessThan(1_000);

    // Markdown like *bold* in a long description counts too, far below the limit
    expect(tree('a: "*one* and *two*"\nb: &x 1\nc: *x\n')).toEqual({
      a: "*one* and *two*",
      b: 1,
      c: 1,
    });
    expect(tree('a: !input "a #c"\n')).toEqual({ a: { "!input": "a #c" } });
  });

  it("refuses an alias without its anchor", () => {
    expect(problem("a: *nothing\n")).toBe(GATE_PROBLEM.unreadable);
  });

  it("refuses YAML 1.2 rules by directive", () => {
    expect(problem("%YAML 1.2\n---\na: 1\n")).toBe(GATE_PROBLEM.unreadable);
    expect(tree("%YAML 1.1\n---\na: y\n")).toEqual({ a: "y" });
  });

  it("refuses raw characters HA's YAML reads otherwise, with the line", () => {
    // NEL, LS, PS and a lone CR break lines for PyYAML only; C1, DEL, NUL it refuses
    const unsafe = ["\u0085", "\u2028", "\u2029", "\r", "\u0090", "\u007f", "\u0000", "\ufeff"];
    for (const character of unsafe) {
      expect(readHaYaml(`a: 1\nb: |-\n  x${character}  token: !env_var X\n`)).toEqual({
        isOk: false,
        problem: { code: GATE_PROBLEM.unreadable, path: "", params: { line: 3, column: 4 } },
      });
    }
    // A BOM at the start and Windows line ends are fine; escapes are text, not breaks
    expect(tree("\ufeffa: 1\r\nb: 2\r\n")).toEqual({ a: 1, b: 2 });
    expect(tree('a: "x\\Ny\\Lz"\n')).toEqual({ a: "x\u0085y\u2028z" });
  });

  it("refuses a key twice in a flow mapping and by another spelling of the same value", () => {
    expect(problem("a: {b: 1, b: 2}\n")).toBe(GATE_PROBLEM.duplicateKey);
    expect(problem("a: 1\n'a': 2\n")).toBe(GATE_PROBLEM.duplicateKey);
    expect(problem("on: 1\ntrue: 2\n")).toBe(GATE_PROBLEM.duplicateKey);
    expect(tree("a: {b: 1}\nc: {b: 2}\n")).toEqual({ a: { b: 1 }, c: { b: 2 } });
  });

  it("reads many keys in one pass, and refuses far more keys than the gate takes unread", () => {
    // Compared pair by pair, 20 000 keys took about 7 s and 30 000 keys 20 s (time limit 8 s).
    // A fixed number of milliseconds fails on a slow or busy CPU (4.9 s in the image build without
    // SSE4.1), so the test compares: four times the keys take about 2.5 times as long in one pass,
    // 16 times pair by pair. The best of two runs each keeps a garbage collection out of it.
    const keys = (count: number) =>
      `${Array.from({ length: count }, (_, index) => `k${index}: 1`).join("\n")}\n`;
    const fastest = (text: string) => {
      let best = Infinity;
      for (let run = 0; run < 2; run += 1) {
        const started = performance.now();
        expect(problem(text)).toBe("ok");
        best = Math.min(best, performance.now() - started);
      }
      return best;
    };
    fastest(keys(1_000)); // warms up
    const few = fastest(keys(2_500));
    const many = fastest(keys(10_000));
    expect(many / few).toBeLessThan(8);

    expect(problem(`a: "${":".repeat(MAX_TREE_NODES + 1)}"\n`)).toBe(GATE_PROBLEM.limit);
  }, 60_000);

  it("refuses long lists, empty brackets and empty lines unread, not only keys", () => {
    // Each well under 1 MB; read, each held the check for seconds (1 MB ran into its time limit)
    const items = MAX_TREE_NODES + 1;
    const texts = {
      flowList: `a: [${Array(items).fill("a").join(",")}]\n`,
      dashList: `a:\n${"  - a\n".repeat(items)}`,
      emptyBrackets: `a: [${Array(items).fill("[]").join(",")}]\n`,
      emptyLines: `a: |\n  x\n${"\n".repeat(MAX_LINES + 1)}  y\n`,
    };
    for (const [name, text] of Object.entries(texts)) {
      expect([name, problem(text)]).toEqual([name, GATE_PROBLEM.limit]);
    }
  });

  it("still reads a list of the length real blueprints have", () => {
    expect(problem(`a:\n${"  - a\n".repeat(20_000)}`)).toBe("ok");
  });
});
