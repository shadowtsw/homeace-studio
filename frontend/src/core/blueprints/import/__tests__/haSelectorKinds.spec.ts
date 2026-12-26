// Copied from core/blueprints/import/__tests__/haSelectorKinds.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { HA_SELECTOR_KINDS, unknownFieldKinds } from "../haSelectorKinds";

describe("unknownFieldKinds (0.17.3, Fund 93)", () => {
  it("names the kinds of a script's fields HA 2026.12 does not know, each once", () => {
    const fields = {
      a: { name: "A", selector: { nope: {} } },
      b: { selector: { text: {} } },
      c: { selector: { nope: { x: 1 } } },
      d: { selector: { nada: null } },
    };
    expect(unknownFieldKinds(fields)).toEqual(["nope", "nada"]);
  });

  it("names none for known kinds, fields without a selector, or no fields at all", () => {
    expect(unknownFieldKinds({ a: { selector: { entity: {} } }, b: { name: "B" } })).toEqual([]);
    expect(unknownFieldKinds({ a: "text", b: { selector: "text" } })).toEqual([]);
    expect(unknownFieldKinds(undefined)).toEqual([]);
    expect(unknownFieldKinds(["a"])).toEqual([]);
  });

  it("knows the 46 kinds HA 2026.12.3 registers, the newest of them too", () => {
    expect(HA_SELECTOR_KINDS.size).toBe(46);
    for (const kind of ["serial_port", "numeric_threshold", "automation_behavior", "app"]) {
      expect(HA_SELECTOR_KINDS.has(kind)).toBe(true);
    }
  });
});
