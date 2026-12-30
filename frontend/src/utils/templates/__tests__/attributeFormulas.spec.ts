import { describe, expect, it } from "vitest";

import { attributeSnippet, quotedText, unquotedText } from "../attributeFormulas";

/** Built from its code: written out, an escape in a test is easily turned into the sign itself. */
const sign = (code: number) => String.fromCodePoint(code);
const BACKSLASH = sign(0x5c);

/** Names from outside, each with the text between the quotes. */
const NAMES: [string, string][] = [
  ["temperature", "temperature"],
  ["Wärme draußen", "Wärme draußen"],
  ["a b.c-d", "a b.c-d"],
  ["wo's", `wo${BACKSLASH}'s`],
  ['say "hi"', 'say "hi"'],
  [`a${BACKSLASH}b`, `a${BACKSLASH}${BACKSLASH}b`],
  [`a${BACKSLASH}'`, `a${BACKSLASH}${BACKSLASH}${BACKSLASH}'`],
  [`a${sign(0x0a)}b`, `a${BACKSLASH}u000ab`],
  [`a${sign(0x2028)}b`, `a${BACKSLASH}u2028b`],
  [
    "}}{{ x }}",
    `${`${BACKSLASH}u007d`.repeat(2)}${`${BACKSLASH}u007b`.repeat(2)} x ${`${BACKSLASH}u007d`.repeat(2)}`,
  ],
  ["{% x #}", `${BACKSLASH}u007b${BACKSLASH}u0025 x ${BACKSLASH}u0023${BACKSLASH}u007d`],
  // Turns the reading order around: never seen, so written as its code
  [`a${sign(0x202e)}b`, `a${BACKSLASH}u202eb`],
  [`a${sign(0xe0067)}`, `a${BACKSLASH}U000e0067`],
  [sign(0x1f600), sign(0x1f600)],
];

describe("the name of an attribute in a formula", () => {
  it.each(NAMES)("%j cannot end the text early, and reads back as it was", (name, inside) => {
    expect(quotedText(name)).toBe(`'${inside}'`);
    expect(unquotedText(inside)).toBe(name);
  });

  it("leaves a code beyond the last sign as it was typed", () => {
    expect(unquotedText(`${BACKSLASH}Uffffffff`)).toBe(`${BACKSLASH}Uffffffff`);
  });

  it("reads a number only where HA takes nothing else, and brings the braces for an empty formula", () => {
    const of = { entityId: "sun.sun", attribute: "elevation" };

    expect(attributeSnippet({ ...of, isNumberOnly: true, isEmpty: true })).toBe(
      "{{ state_attr('sun.sun', 'elevation') | float }}",
    );
    expect(attributeSnippet({ ...of, isNumberOnly: false, isEmpty: false })).toBe(
      "state_attr('sun.sun', 'elevation')",
    );
  });
});
