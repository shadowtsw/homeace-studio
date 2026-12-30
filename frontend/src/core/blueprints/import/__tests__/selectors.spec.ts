// Copied from core/blueprints/import/__tests__/selectors.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { fieldOf, withoutEmptyValues } from "../selectors";

describe("a choice of several with nothing ticked (0.18, Fund 176)", () => {
  const input = (key: string, options: Record<string, unknown>, fallback?: unknown) => ({
    key,
    selector: { kind: "select", options },
    default: fallback,
  });

  it("is a value where the default ticks something, and nowhere else", () => {
    const inputs = [
      input("days", { multiple: true }, ["mon"]),
      input("one_day", { multiple: true }, "mon"),
      input("free", { multiple: true }, []),
      input("required", { multiple: true }),
      input("single", {}, "mon"),
      { key: "lamps", selector: { kind: "entity", options: { multiple: true } }, default: ["a.b"] },
    ];
    const values = { ...Object.fromEntries(inputs.map(({ key }) => [key, []])), other: [] };

    expect(withoutEmptyValues({ values, inputs })).toEqual({ days: [], one_day: [] });
    expect(withoutEmptyValues({ values: { days: null, one_day: "" }, inputs })).toEqual({});
  });
});

describe("fieldOf", () => {
  it("gives a list of texts the YAML field, one text its line (0.18, Fund 176)", () => {
    expect(fieldOf({ kind: "text", options: { multiple: true } })).toBe("yaml");
    expect(fieldOf({ kind: "text", options: { multiple: false } })).toBe("text");
    expect(fieldOf({ kind: "text", options: {} })).toBe("text");
  });
});
