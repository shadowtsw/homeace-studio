// Copied from core/blueprints/import/tree.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG, type InputRef } from "./blueprintFormat";

/** Reading and walking JSON trees that came from outside. */

export type Raw = Record<string, unknown>;

/** A plain object: not null and not a list. */

export function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A value that gives nothing: undefined, null, "", [] or {}. HomeAce leaves it out when saving, so HA
 * takes the default; a required input with it is missing. One rule for the form, the check before
 * moving to a version, and saving (review 0.17, R1-F4).
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return isRecord(value) && Object.keys(value).length === 0;
}

/** Own keys only: a key from outside never reaches the prototype. */
export function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** The object's own value for `key`, never one from its prototype. */
export function own(object: Raw, key: string): unknown {
  return hasOwn(object, key) ? object[key] : undefined;
}

/** Keys that could reach an object's prototype when copied naively. */
export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/** `{ "!input": "name" }`: exactly that key, with a text. */
export function isInputRef(value: unknown): value is InputRef {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === INPUT_TAG && typeof value[INPUT_TAG] === "string";
}

/** `{ "!input": key }`: the reference a blueprint's body holds in place of a value. */

export function inputRef(key: string): InputRef {
  return { [INPUT_TAG]: key };
}

/** Appends one level to a path, as the flow view does: `join("actions", 2)` → "actions.2". */
export function join(path: string, part: string | number): string {
  return path === "" ? String(part) : `${path}.${part}`;
}

/**
 * Visits every value of a tree with its path, depth first, parents before children. `visit` answers
 * false to skip the children of that value.
 */
export function walk(
  value: unknown,
  visit: (value: unknown, path: string) => boolean | void,
  path = "",
): void {
  if (visit(value, path) === false) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, visit, join(path, index)));
  } else if (isRecord(value) && !isInputRef(value)) {
    for (const key of Object.keys(value)) walk(value[key], visit, join(path, key));
  }
}

/** The value at a dotted path, or undefined. */
export function valueAt(tree: unknown, path: string): unknown {
  if (path === "") return tree;
  let current: unknown = tree;
  for (const part of path.split(".")) {
    if (Array.isArray(current)) current = current[Number(part)];
    else if (isRecord(current)) current = own(current, part);
    else return undefined;
  }
  return current;
}

/** A deep copy of plain JSON (the trees here never hold anything else). */
export function copyTree<T>(value: T): T {
  return structuredClone(value);
}

/** HA's own test (`is_template_string`): an expression, a statement or a comment. */
const TEMPLATE_MARK = /\{\{|\{%|\{#/;

/** A value HA renders as a template. */
export function isTemplate(value: unknown): value is string {
  return typeof value === "string" && TEMPLATE_MARK.test(value);
}

const HTML_TAG = /<[^>]*>/g;

/** A part `plainText` drops: everything from a `<` to the next `>` (a lone one stays). */
export function hasTag(text: unknown): text is string {
  return typeof text === "string" && /<[^>]*>/.test(text);
}

/** Half of a character pair without its other half (a lone surrogate, e.g. from the escape `\ud800`). */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/**
 * A text without lone surrogates (`String.prototype.isWellFormed`). HA reads such a text, but its
 * YAML writer cannot write it, so saving would fail with a general error.
 *
 * @example isWellFormedText("Licht 💡") // true
 * @example isWellFormedText("\ud800") // false
 */
export function isWellFormedText(text: string): boolean {
  return !LONE_SURROGATE.test(text);
}

function isInvisible(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  const isControl = (code < 0x20 && code !== 0x0a) || (code >= 0x7f && code < 0xa0);
  const isZeroWidthOrMark = code >= 0x200b && code <= 0x200f;
  const isDirection = (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);

  return isControl || isZeroWidthOrMark || isDirection || code === 0xfeff;
}

/**
 * Plain text from a foreign string for showing it: no HTML tags, no invisible or control characters
 * (line breaks stay when `isMultiline`), at most `maxLength` characters. Never markup: the frontend
 * shows it as text.
 *
 * @example plainText({ text: "<b>Bad</b>licht\u202e", maxLength: 40 }) // "Badlicht"
 * @param keepTags - Leaves `<…>` in, to show a text as it was next to the one taken.
 */
export function plainText({
  text,
  maxLength,
  isMultiline = false,
  keepTags = false,
}: {
  text: unknown;
  maxLength: number;
  isMultiline?: boolean;
  keepTags?: boolean;
}): string {
  if (typeof text !== "string") return "";
  const withBreaks = text.replace(/\r\n?/g, "\n");
  const lines = isMultiline ? withBreaks : withBreaks.replace(/\n+/g, " ");
  const visible = [...(keepTags ? lines : lines.replace(HTML_TAG, ""))].filter(
    (character) => !isInvisible(character),
  );
  const trimmed = visible.join("").trim();

  return [...trimmed].slice(0, maxLength).join("");
}
