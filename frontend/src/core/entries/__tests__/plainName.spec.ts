// Copied from core/entries/__tests__/plainName.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { isPlainName, plainNameOf } from "../plainName";

const TAB = String.fromCharCode(9);
const LINE_BREAK = String.fromCharCode(10);
const ESCAPE = String.fromCharCode(27);
const NEXT_LINE = String.fromCharCode(0x85);
const HALF_PAIR = String.fromCharCode(0xd83d);
const SUN_WITH_FACE = String.fromCodePoint(0x1f31e);

describe("isPlainName", () => {
  it("takes names with letters, umlauts, signs, emoji and inner spaces", () => {
    for (const name of ["Flur aus", "Büro – Licht", "Haus/Terrasse", `Sonne ${SUN_WITH_FACE}`]) {
      expect(isPlainName(name)).toBe(true);
    }
  });

  it("refuses a control character: tab, line break, escape, C1", () => {
    for (const bad of [TAB, LINE_BREAK, ESCAPE, NEXT_LINE]) {
      expect(isPlainName(`Flur${bad}aus`)).toBe(false);
    }
  });

  it("refuses half a character pair and anything that is no text", () => {
    expect(isPlainName(`Flur${HALF_PAIR}`)).toBe(false);
    expect(isPlainName(null)).toBe(false);
    expect(isPlainName(42)).toBe(false);
  });
});

describe("plainNameOf", () => {
  it("replaces each run of control characters and half pairs with one space", () => {
    expect(plainNameOf(`Flur${TAB}aus`)).toBe("Flur aus");
    expect(plainNameOf(`Flur${TAB}${LINE_BREAK}${ESCAPE}aus${NEXT_LINE}`)).toBe("Flur aus ");
    expect(plainNameOf(`${HALF_PAIR}Flur`)).toBe(" Flur");
  });

  it("keeps whole character pairs and plain names as they are", () => {
    expect(plainNameOf(`Sonne ${SUN_WITH_FACE}`)).toBe(`Sonne ${SUN_WITH_FACE}`);
    expect(plainNameOf("Büro – Licht")).toBe("Büro – Licht");
  });

  it("always gives a plain name", () => {
    const bad = `a${TAB}${HALF_PAIR}b${String.fromCharCode(0xdc00)}${SUN_WITH_FACE}${NEXT_LINE}`;

    expect(isPlainName(plainNameOf(bad))).toBe(true);
    expect(plainNameOf(bad)).toBe(`a b ${SUN_WITH_FACE} `);
  });
});
