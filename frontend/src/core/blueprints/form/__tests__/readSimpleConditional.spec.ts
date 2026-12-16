// Copied from core/blueprints/form/__tests__/readSimpleConditional.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  readSimpleConditional,
  SIMPLE_KIND,
  simpleFormula,
  type SimpleConditional,
} from "../conditional";

/** `n` rows, each "nobody home -> its number", then the number `n` as the fallback. */
function manyRows(count: number): SimpleConditional {
  return {
    rows: Array.from({ length: count }, (_, index) => ({
      conditions: [{ kind: SIMPLE_KIND.presence, isSomeone: false } as const],
      value: index,
    })),
    otherwise: count,
  };
}

function templateOf(simple: SimpleConditional): string {
  const written = simpleFormula(simple);
  if (!written.isOk) throw new Error("the fixture must give a formula");
  return written.template;
}

describe("readSimpleConditional: text from outside", () => {
  it("takes no value that is not a text", () => {
    for (const value of [undefined, null, 17, {}, [], true]) {
      expect(readSimpleConditional(value)).toBeNull();
    }
  });

  it("takes a text longer than the limit without reading it", () => {
    const own = templateOf(manyRows(1));
    const padded = `{{ ${" ".repeat(20_000)}${own.slice(3)}`;
    expect(padded.length).toBeGreaterThan(20_000);
    expect(readSimpleConditional(padded)).toBeNull();
  });

  it("takes the most rows it allows and no more", () => {
    // 50 rows (MAX_ROWS) still read back, the 51st does not
    expect(readSimpleConditional(templateOf(manyRows(50)))).toEqual(manyRows(50));
    expect(readSimpleConditional(templateOf(manyRows(51)))).toBeNull();
  });

  it("leaves a text with a bracket missing alone", () => {
    const own = templateOf(manyRows(2));
    expect(own.endsWith("else 2) }}")).toBe(true);
    expect(readSimpleConditional(own.replace("else 2) }}", "else 2 }}"))).toBeNull();
    expect(readSimpleConditional(own.replace("else 2) }}", "else 2)) }}"))).toBeNull();
    expect(readSimpleConditional(own.replace("(states(", "((states("))).toBeNull();
  });

  it("leaves a text with an open quote alone", () => {
    expect(readSimpleConditional("{{ 'abc if (true) else 1 }}")).toBeNull();
    expect(readSimpleConditional("{{ 1 if (true) else 'abc }}")).toBeNull();
  });

  it("needs at least one row", () => {
    expect(readSimpleConditional("{{ 21 }}")).toBeNull();
    expect(readSimpleConditional("{{  }}")).toBeNull();
  });

  it("leaves a formula without its fallback alone", () => {
    expect(readSimpleConditional("{{ 17 if (states('zone.home') | float(0) < 1) }}")).toBeNull();
  });
});
