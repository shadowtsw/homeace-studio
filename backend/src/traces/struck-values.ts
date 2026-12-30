import { isNoValue } from "../hidden-texts/hidden-text";

/** What stands in the place of a value that was left out. */
export const LEFT_OUT = "…";

/**
 * Shorter values stay: "1" or "a" also turns up in ordinary text ("0 - 1", "as a number"). Every one
 * of them left out would take the error apart, and the gaps would give the value away all the same.
 */
const MIN_STRUCK_LENGTH = 3;

const SYNTAX_CHARS = /[\\^$.*+?()[\]{}|/]/g;
/** A letter, a digit or "_": such a neighbour makes it part of a longer word or number. */
const WORD_CHAR = "[\\p{L}\\p{N}_]";
const STARTS_AS_WORD = new RegExp(`^${WORD_CHAR}`, "u");
const ENDS_AS_WORD = new RegExp(`${WORD_CHAR}$`, "u");

/** Matches `value` as a word of its own, never inside a longer one ("1234" not in "sensor.x_1234"). */
function wordPattern(value: string): RegExp {
  const before = STARTS_AS_WORD.test(value) ? `(?<!${WORD_CHAR})` : "";
  const after = ENDS_AS_WORD.test(value) ? `(?!${WORD_CHAR})` : "";

  return new RegExp(before + value.replace(SYNTAX_CHARS, "\\$&") + after, "gu");
}

/**
 * A text of HA without the hidden values we know, wherever they stand in it, in quotes or not. HA
 * trims what a formula gives, so the spaces around a value do not count.
 *
 * @example struckFrom({ text: "Value 9999 for number.x is outside", values: ["9999"] })
 * // "Value … for number.x is outside"
 */
export function struckFrom({ text, values }: { text: string; values: Iterable<string> }): string {
  const words = [...new Set([...values].map((value) => value.trim()))]
    .filter((value) => value.length >= MIN_STRUCK_LENGTH && !isNoValue(value))
    // The longer first: one value may be a part of another
    .sort((a, b) => b.length - a.length);

  return words.reduce((rest, word) => rest.replace(wordPattern(word), LEFT_OUT), text);
}
