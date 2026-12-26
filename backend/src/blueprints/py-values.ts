/**
 * How HA's validators read a value, written after Python's own rules (helpers/config_validation.py
 * and probatio in 2026.12.3, every answer tried in its container). Used to find what HA saves and
 * then does not run (0.17.3, Fund 79 and 93). Never stricter than HA: where JavaScript cannot tell,
 * the value counts as fine.
 */

/** Python's `str.isspace()`: JavaScript's `\s` without U+FEFF, and FS, GS, RS, US and NEL on top. */
const PY_SPACE = new Set([0x1c, 0x1d, 0x1e, 0x1f, 0x85].map((code) => String.fromCharCode(code)));
const NO_PY_SPACE = String.fromCharCode(0xfeff);
export const isPySpace = (char: string): boolean =>
  (/\s/u.test(char) && char !== NO_PY_SPACE) || PY_SPACE.has(char);

/** Python's `strip()`: the text without that space around it. */
export function pyStrip(value: string): string {
  const chars = [...value];
  let start = 0;
  let end = chars.length;
  while (start < end && isPySpace(chars[start] ?? "")) start += 1;
  while (end > start && isPySpace(chars[end - 1] ?? "")) end -= 1;
  return chars.slice(start, end).join("");
}

/**
 * `Coerce(int)` then at least `from`: a number is cut to its whole part (2.7 is 2, -0.5 is 0), a
 * text needs digits (an optional sign, space around, `_` between two digits), true and false are 1
 * and 0, anything else is no number. Digits of another script count as fine.
 */
export function isPyIntFrom(value: unknown, from: number): boolean {
  if (typeof value === "boolean") return Number(value) >= from;
  if (typeof value === "number") return Number.isFinite(value) && Math.trunc(value) >= from;
  if (typeof value !== "string") return false;
  const digits = pyStrip(value).replace(/(?<=\p{Nd})_(?=\p{Nd})/gu, "");
  if (!/^[+-]?\p{Nd}+$/u.test(digits)) return false;
  if (!/^[+-]?[0-9]+$/.test(digits)) return true;
  return Number(digits) >= from;
}

const PY_TRUE = ["1", "true", "yes", "on", "enable"];
const PY_FALSE = ["0", "false", "no", "off", "disable"];

/** `cv.boolean`: true or false, any number, or one of HA's words for them in any case. */
export function isPyBoolean(value: unknown): boolean {
  if (typeof value === "boolean" || typeof value === "number") return true;
  if (typeof value !== "string") return false;
  const word = pyStrip(value.toLowerCase());
  return PY_TRUE.includes(word) || PY_FALSE.includes(word);
}

/** What `cv.boolean` makes of a value it takes (`isPyBoolean`): any number but 0, a word for true. */
export function isPyTrue(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return typeof value === "string" && PY_TRUE.includes(pyStrip(value.toLowerCase()));
}

/** `cv.string`: anything but nothing, a list or a mapping (a number becomes its text). */
export const isPyText = (value: unknown): boolean =>
  value !== null && value !== undefined && typeof value !== "object";
