/**
 * Attributes in formulas (0.18, Fund 160): `state_attr('climate.bath', 'temperature')`. The name of an
 * attribute comes from outside (an integration, a schedule's extras) and may hold anything, so it is
 * written as a Jinja text that cannot end early.
 */

/** Starts an escape in a Jinja text, as in JavaScript and Python. */
const BACKSLASH = "\\";
/**
 * What would end the text or the formula, break the line or not be seen: control characters, the line
 * breaks and the invisible signs of Unicode, and the characters of Jinja's own signs. Written as
 * their code.
 */
const CODED = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}{}%#]/gu;
const HEX = 16;
const SHORT_CODE = 4;
const LONG_CODE = 8;
const LAST_CODE_POINT = 0x10ffff;

/** A Jinja text in single or double quotes, escapes included; two groups, one per kind of quote. */
export const QUOTED_TEXT = `(?:'((?:[^'\\\\]|\\\\[\\s\\S])*)'|"((?:[^"\\\\]|\\\\[\\s\\S])*)")`;

/** What an escape stands for, as far as a name needs it. */
const ESCAPE = /\\(?:u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|([\s\S]))/g;

/**
 * A text as a formula writes it, in single quotes.
 *
 * @example quotedText("temperature") // "'temperature'"
 * @example quotedText("a'b") // "'a\\'b'"
 */
export function quotedText(text: string): string {
  const escaped = text
    .replaceAll(BACKSLASH, BACKSLASH + BACKSLASH)
    .replaceAll("'", `${BACKSLASH}'`)
    .replace(CODED, (sign) => codeOf(sign.codePointAt(0) ?? 0));

  return `'${escaped}'`;
}

/** As Python reads it: `u` with four digits, `U` with eight for what does not fit into four. */
function codeOf(point: number): string {
  const digits = point.toString(HEX);

  return digits.length > SHORT_CODE
    ? `${BACKSLASH}U${digits.padStart(LONG_CODE, "0")}`
    : `${BACKSLASH}u${digits.padStart(SHORT_CODE, "0")}`;
}

/** The text between the quotes of a formula as it is meant; the way back of {@link quotedText}. */
export function unquotedText(escaped: string): string {
  return escaped.replace(ESCAPE, (match: string, short?: string, long?: string, sign?: string) => {
    if (sign !== undefined) return sign;
    const point = Number.parseInt(short ?? long ?? "", HEX);
    // HA refuses a code beyond the last sign; as text it stays what was typed
    return point > LAST_CODE_POINT ? match : String.fromCodePoint(point);
  });
}

/**
 * What "In Formel einfügen" puts at the cursor for an attribute: HA keeps its kind (a number stays
 * one, yes/no too), so `| float` stands only where HA takes nothing but a number: an extra of a
 * schedule may be the text "80". An empty formula gets `{{ }}` around it.
 *
 * @example attributeSnippet({ entityId: "sun.sun", attribute: "elevation", isNumberOnly: true, isEmpty: true })
 *   // "{{ state_attr('sun.sun', 'elevation') | float }}"
 */
export function attributeSnippet({
  entityId,
  attribute,
  isNumberOnly,
  isEmpty,
}: {
  entityId: string;
  attribute: string;
  isNumberOnly: boolean;
  isEmpty: boolean;
}): string {
  const read = `state_attr('${entityId}', ${quotedText(attribute)})${isNumberOnly ? " | float" : ""}`;

  return isEmpty ? `{{ ${read} }}` : read;
}
