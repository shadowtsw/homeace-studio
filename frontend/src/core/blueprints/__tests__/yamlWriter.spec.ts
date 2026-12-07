// Copied from core/blueprints/__tests__/yamlWriter.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { writeYaml } from "../yamlWriter";

const lines = (...rows: string[]) => `${rows.join("\n")}\n`;

describe("writeYaml", () => {
  it("quotes what HA's YAML would read as something else than text", () => {
    const yaml = writeYaml({
      a: "on",
      b: "07:00",
      c: "y",
      d: "1e3",
      e: "",
      f: "light.kitchen",
      g: "Turn on the light",
      h: "{{ states('sensor.x') }}",
      i: "~",
      j: "- not a list",
    });
    expect(yaml).toBe(
      lines(
        'a: "on"',
        'b: "07:00"',
        'c: "y"',
        'd: "1e3"',
        'e: ""',
        "f: light.kitchen",
        "g: Turn on the light",
        `h: "{{ states('sensor.x') }}"`,
        'i: "~"',
        'j: "- not a list"',
      ),
    );
  });

  it("writes numbers the way PyYAML reads them, and null, booleans, empty lists", () => {
    expect(writeYaml({ a: 1e21, b: 0.5, c: -0, d: true, e: null, f: [], g: {} })).toBe(
      lines("a: 1.0e+21", "b: 0.5", "c: 0", "d: true", "e: null", "f: []", "g: {}"),
    );
  });

  it("writes inputs as tags, lists of steps the way HA writes them", () => {
    const yaml = writeYaml({
      triggers: [{ trigger: "state", entity_id: { "!input": "motion" }, to: "on" }],
      actions: [[1, 2], "text"],
    });
    expect(yaml).toBe(
      lines(
        "triggers:",
        "  - trigger: state",
        "    entity_id: !input motion",
        '    to: "on"',
        "actions:",
        "  -",
        "    - 1",
        "    - 2",
        "  - text",
      ),
    );
  });

  it("writes texts over several lines as literal blocks with the right ending", () => {
    expect(writeYaml({ a: "one\ntwo\n", b: "one\ntwo", c: "one\n\n" })).toBe(
      lines("a: |", "  one", "  two", "b: |-", "  one", "  two", "c: |+", "  one", ""),
    );
  });

  it("falls back to quotes where a block cannot hold the text", () => {
    const control = `one${String.fromCharCode(7)}\ntwo`;
    const indented = "  one\ntwo";
    const yaml = writeYaml({ a: control, b: indented });
    expect(yaml).toBe(lines(`a: ${JSON.stringify(control)}`, `b: ${JSON.stringify(indented)}`));
  });

  it("quotes keys that are no plain words", () => {
    expect(writeYaml({ on: 1, "a b": 2, "a: b": 3 })).toBe(lines('"on": 1', "a b: 2", '"a: b": 3'));
  });
});
