// Copied from core/blueprints/recipe/yamlWriter.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG } from "../import/blueprintFormat";
import { isInputRef, isRecord } from "../import/tree";

/**
 * Writes a JSON tree as YAML for HA (`blueprint/save` takes text), with every `InputRef` as
 * `!input name`. No dependency: the trees are plain JSON, so a small writer is enough.
 *
 * HA reads YAML with 1.1 rules (PyYAML): `on`, `yes`, `no`, `07:00`, `1:30`, `1e3`, `~` and dates
 * are not text there. The writer leaves a text plain only when it is plainly a word, an entity ID or
 * a sentence without YAML signs, and puts everything else in double quotes. A text over several lines
 * becomes a literal block (`|`), the way templates read best.
 *
 * @param options.plainKeyOf - The text a key gets without quotes although it is none for HA (a
 *   number); null for every other key. The caller reads the result back.
 */
export function writeYaml(
  tree: unknown,
  { plainKeyOf = () => null }: { plainKeyOf?: (key: string) => string | null } = {},
): string {
  const lines: string[] = [];
  writeNode(tree, 0, { lines, keyText: (key) => plainKeyOf(key) ?? keyText(key) }, null);
  return `${lines.join("\n")}\n`;
}

/** The lines written so far, and how a key is written. */
type Output = { lines: string[]; keyText: (key: string) => string };

const INDENT = "  ";

/** Words YAML 1.1 or 1.2 reads as something else than text. */
const RESERVED = new Set([
  "y",
  "Y",
  "yes",
  "Yes",
  "YES",
  "n",
  "N",
  "no",
  "No",
  "NO",
  "true",
  "True",
  "TRUE",
  "false",
  "False",
  "FALSE",
  "on",
  "On",
  "ON",
  "off",
  "Off",
  "OFF",
  "null",
  "Null",
  "NULL",
  "~",
]);

/** A text that stays plain: starts with a letter or `_`, then letters, digits and `_ . / + -`, spaces between words. */
const PLAIN = /^[A-Za-z_][A-Za-z0-9_./+-]*(?: [A-Za-z0-9_./+-]+)*$/;

function isPlain(text: string): boolean {
  return PLAIN.test(text) && !RESERVED.has(text);
}

/**
 * Characters HA's YAML reader (PyYAML) reads differently from the yaml library or refuses: controls
 * (C0 but tab, line feed and carriage return; DEL; C1 with NEL), the separators U+2028 and U+2029
 * (PyYAML takes NEL, LS and PS as line breaks), the BOM and the non-characters U+FFFE/U+FFFF, and
 * a surrogate without its pair.
 */
const UNSAFE_CHARACTER =
  /[^\t\n\r\x20-\x7e\xa0-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]|[\u2028\u2029\ufeff]/u;

/**
 * A text HA must never get as YAML: an unsafe character, or a carriage return without a line feed
 * (a line break for PyYAML, not for the yaml library). A BOM at the very start is the caller's to
 * strip.
 */
export const HA_UNSAFE_TEXT = new RegExp(`${UNSAFE_CHARACTER.source}|\\r(?!\\n)`, "u");

/** What `quoted` still escapes after JSON.stringify (which escapes C0 and lone surrogates). */
const UNSAFE_AFTER_JSON = /[\x7f-\x9f\u2028\u2029\ufeff\ufffe\uffff]/g;

/** A text in double quotes, escaped like JSON (YAML's double quotes read JSON escapes). */
function quoted(text: string): string {
  // Never raw in the file: what PyYAML reads as a line break or refuses (NEL, C1, DEL, LS, PS, BOM)
  return JSON.stringify(text).replace(
    UNSAFE_AFTER_JSON,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return numberText(value);
  if (typeof value === "string") return isPlain(value) ? value : quoted(value);
  // The trees are JSON: nothing else reaches here; should it, it is written as nothing
  return "null";
}

/**
 * What a literal block cannot hold: every unsafe character and every carriage return; only escapes
 * keep them exact. A raw NEL in a block would start a new line for HA, outside the block.
 */
function needsEscape(text: string): boolean {
  return text.includes("\r") || UNSAFE_CHARACTER.test(text);
}

/** PyYAML reads a float only with a dot, and an exponent only with a sign: 1e21 → 1.0e+21. */
function numberText(value: number): string {
  if (!Number.isFinite(value)) return "null";
  if (Object.is(value, -0)) return "0";
  const text = String(value);
  if (!/e/i.test(text)) return text;
  const [mantissa = "0", exponent = "0"] = text.split(/e/i);
  const withDot = mantissa.includes(".") ? mantissa : `${mantissa}.0`;
  const signed = /^[+-]/.test(exponent) ? exponent : `+${exponent}`;
  return `${withDot}e${signed}`;
}

/** The block's chomping mark by the number of line breaks at the end: strip, clip, keep. */
function chompingOf(trailing: number): string {
  if (trailing === 0) return "-";
  return trailing === 1 ? "" : "+";
}

/** A multi-line text as a literal block, when YAML can hold it exactly; null otherwise. */
function literalBlock(text: string, indent: string): string[] | null {
  if (!text.includes("\n")) return null;
  // Control characters need escapes; YAML takes the block's indentation from its first line with
  // text, so that line must not start with a space, and no line may be spaces only
  const hasControl = needsEscape(text);
  const startsIndented = /^\n*[ \t]/.test(text);
  const hasBlankWithSpaces = text.split("\n").some((line) => line !== "" && line.trim() === "");
  if (hasControl || startsIndented || hasBlankWithSpaces) return null;
  const trailing = /\n*$/.exec(text)?.[0].length ?? 0;
  const chomping = chompingOf(trailing);
  const body = trailing === 0 ? text : text.slice(0, text.length - trailing);
  const lines = body.split("\n").map((line) => (line === "" ? "" : `${indent}${line}`));
  const extra = trailing > 1 ? Array.from({ length: trailing - 1 }, () => "") : [];
  return [`|${chomping}`, ...lines, ...extra];
}

function keyText(key: string): string {
  return isPlain(key) ? key : quoted(key);
}

function isEmptyContainer(value: unknown): boolean {
  return (
    (Array.isArray(value) && value.length === 0) ||
    (isRecord(value) && !isInputRef(value) && Object.keys(value).length === 0)
  );
}

/** An input name that reads back as itself without quotes (the gate allows no other). */
const PLAIN_INPUT_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;

function inline(value: unknown): string {
  if (isInputRef(value)) {
    // Quoted when it is no plain name: `a #c` or `&x y` would read back as something else
    const name = value[INPUT_TAG];
    return `${INPUT_TAG} ${PLAIN_INPUT_NAME.test(name) ? name : quoted(name)}`;
  }
  if (Array.isArray(value)) return "[]";
  if (isRecord(value)) return "{}";
  return scalar(value);
}

const isScalarLike = (value: unknown): boolean =>
  isInputRef(value) || isEmptyContainer(value) || !(Array.isArray(value) || isRecord(value));

/**
 * @param prefix - What starts the first line (`key:` or `-`); null at the top.
 */
function writeNode(value: unknown, level: number, out: Output, prefix: string | null): void {
  const { lines } = out;
  const indent = INDENT.repeat(level);

  if (isScalarLike(value)) {
    const block = typeof value === "string" ? literalBlock(value, INDENT.repeat(level + 1)) : null;
    if (block) {
      const [head, ...rest] = block;
      lines.push(`${indent}${prefix ? `${prefix} ` : ""}${head}`, ...rest);
    } else {
      lines.push(`${indent}${prefix ? `${prefix} ` : ""}${inline(value)}`);
    }
    return;
  }

  if (prefix !== null) lines.push(`${indent}${prefix}`);
  const inner = prefix === null ? level : level + 1;

  if (Array.isArray(value)) {
    for (const item of value) writeListItem(item, inner, out);
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    writeNode(child, inner, out, `${out.keyText(key)}:`);
  }
}

/** `- key: value` with the item's further keys under it, the way HA writes steps. */
function writeListItem(item: unknown, level: number, out: Output): void {
  const { lines } = out;
  const indent = INDENT.repeat(level);
  if (isScalarLike(item)) {
    writeNode(item, level, out, "-");
    return;
  }
  const start = lines.length;
  // The item is written one level deeper, then its first line gets the dash
  if (Array.isArray(item)) {
    lines.push(`${indent}-`);
    for (const inner of item) writeListItem(inner, level + 1, out);
    return;
  }
  writeNode(item, level + 1, out, null);
  const first = lines[start] ?? "";
  lines[start] = `${indent}- ${first.slice(indent.length + INDENT.length)}`;
}
