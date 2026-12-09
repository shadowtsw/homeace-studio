import { describe, expect, it } from "vitest";

import { resultText } from "../resultText";

const words = { yes: "wahr", no: "falsch", empty: "(leer)" };

describe("resultText (0.17 #7)", () => {
  it.each([
    [true, "✓ wahr"],
    [false, "✗ falsch"],
    [22.5, "22,5"],
    [null, "(leer)"],
    ["", "(leer)"],
    ["home", "home"],
    [["a", 1], '["a",1]'],
  ])("shows %o as %s", (result, text) => {
    expect(resultText({ result, locale: "de", words })).toBe(text);
  });

  it("cuts a very long result", () => {
    const text = resultText({ result: "x".repeat(1000), locale: "de", words });
    expect(text).toHaveLength(300);
    expect(text.endsWith("…")).toBe(true);
  });
});
