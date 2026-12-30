// Copied from core/blueprints/recipe/hiddenSecrets.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isTemplate } from "../import/tree";
import { isThingText } from "./privateContacts";
import { secretOf, type Finding } from "./privateText";
import { SECRET_LOOK, secretLookOf } from "./secretName";

/**
 * A secret that does not stand alone under its key: an item of a list, or a fixed text of a formula.
 * Only ever added to what the rules by place find (`privateValues.ts`).
 */

const INDEX = /^\d+$/;
const DIGITS = /^\d{3,}$/;
/** A longer formula is not taken apart: the page would stand still while it is. */
const MAX_FORMULA = 20_000;
const AUTHORIZATION = /^authorization$/i;
const LOGIN_KIND = /^(?:basic|bearer|digest|token)(?:\s+|$)/i;
/** The kind of login alone, as in "Bearer {{ token }}". */
const LOGIN_WORD = /^(?:basic|bearer|digest|token)$/i;
/** Something to read: a sign between two formulas is nothing. */
const HAS_TEXT = /[\p{L}\d]/u;
const COMMENT = /\{#[\s\S]*?#\}/g;
const TAG = /(\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\})/;
const LITERAL = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;
/** A literal after these is what the formula puts out, not what it compares or looks up. */
const PUT_OUT_BEFORE = /(?:^|\belse|\bor|~|\+)$/;

export function hiddenSecrets({ path, value }: { path: string; value: unknown }): Finding[] {
  const parts = path.split(".");
  const isItem = INDEX.test(parts.at(-1) ?? "");
  const isFormula = isTemplate(value);
  if (!isFormula && !isItem) return [];

  const name = [...parts].reverse().find((part) => !INDEX.test(part)) ?? "";
  const look = secretLookOf(name);
  if (!look) return [];

  return writtenTexts(value)
    .map((text) => (AUTHORIZATION.test(name) ? text.replace(LOGIN_KIND, "") : text))
    .filter((text) => HAS_TEXT.test(text) && !LOGIN_WORD.test(text) && !isThingText(text))
    .filter((text) => look !== SECRET_LOOK.digits || DIGITS.test(text))
    .map((text) => ({ ...secretOf(text), isFormula }));
}

/** The fixed texts of a formula, or the value of a list item itself. */
function writtenTexts(value: unknown): string[] {
  if (isTemplate(value)) return value.length > MAX_FORMULA ? [] : fixedTexts(value);

  return typeof value === "string" || typeof value === "number" ? [String(value)] : [];
}

/**
 * What a formula writes down itself: the literals it puts out, and the text of a branch
 * (`{% if x %}1234{% endif %}`). Text glued to an output ("/api/{{ x }}") is none.
 */
function fixedTexts(template: string): string[] {
  const parts = template.replace(COMMENT, "").split(TAG);
  /** No output tag right before or after it. */
  const isOnItsOwn = (index: number): boolean =>
    [parts[index - 1], parts[index + 1]].every((tag) => !tag?.startsWith("{{"));

  return parts.flatMap((part, index) => {
    // Odd parts are the tags, even ones the text between them
    if (index % 2 === 0) return isOnItsOwn(index) ? [part.trim()] : [];
    const inner = part.slice(2, -2).replace(/^-|-$/g, "").trim();
    if (part.startsWith("{{")) return putOut(inner);
    const set = /^set\s+\w+\s*=([\s\S]*)$/.exec(inner);

    return set ? putOut((set[1] ?? "").trim()) : [];
  });
}

/** The literals an expression puts out: `'1234'`, `'a' if x else 'b'`, `1234`. */
function putOut(expression: string): string[] {
  if (DIGITS.test(expression)) return [expression];

  return [...expression.matchAll(LITERAL)].flatMap((match) => {
    const before = expression.slice(0, match.index).trimEnd();
    const after = expression.slice(match.index + match[0].length).trimStart();
    const isPutOut = PUT_OUT_BEFORE.test(before) || /^if\b/.test(after);

    return isPutOut ? [match[1] ?? match[2] ?? ""] : [];
  });
}
