import { codeWithoutStrings } from "../core/blueprints/import/formulas";

/**
 * How a trigger's formula uses a name HA does not know there (0.17.3, Fund 101). HA renders trigger
 * formulas leniently: an unknown name is Jinja's `Undefined`, which only logs a warning where it
 * counts as empty (yes/no, text, a loop, `==`) and raises where it is compared, computed with, or
 * read into (`> < + - * / % .x [0]`, HA's `float` and `int`). Only that makes the trigger fail.
 *
 * Whether the formula gets there may depend on the home (`is_state(…) and …`). Saving never may
 * (owner 21.12.2026), so this is read from the text, never from a render with today's states.
 */

/** Words that make a formula take one way or another, or loop: which part runs depends on the home. */
const BRANCHING =
  /\b(?:and|or|if|elif|else|for|macro|call|block|include|import|from|with|filter|recursive)\b/;
/** Right after the name: it is compared, computed with, read into, or turned into a number. */
const FAILS_AFTER = /^(?:\*|\/|%|\+|-|<|>|\.\s*[A-Za-z_]|\[|\|\s*(?:float|int)\b)/;
/** Right before the name: an operator whose other side it is. */
const FAILS_BEFORE = /(?:\*|\/|%|\+|-|<=?|>=?)$/;
/** Defined in the formula itself: `{% set a, b = … %}`, `{% for x in … %}`, a macro's arguments. */
const DEFINED = [
  /\bset\s+([A-Za-z_][\w\s,]*?)\s*(?:=|$)/g,
  /\bfor\s+([A-Za-z_][\w\s,]*?)\s+in\b/g,
  /\b(?:macro\s+[A-Za-z_]\w*|call)\s*\(([^)]*)\)/g,
  /\bas\s+([A-Za-z_]\w*)/g,
];
/** Names Jinja gives inside loops, macros and calls. */
const GIVEN_INSIDE = ["loop", "caller", "varargs", "kwargs"];

/** A formula's code without texts and without the `-`/`+` of Jinja's whitespace control. */
function codeOf(template: string): string[] {
  return codeWithoutStrings(template).map((code) => code.replace(/^[-+]|[-+]$/g, " "));
}

/** Whether every part of the formula runs whatever the home's state is: no `and`, `or`, `if`, loop. */
export function isStraight(template: string): boolean {
  return !codeOf(template).some((code) => BRANCHING.test(code));
}

/** The names the formula defines itself; they are never unknown to HA. */
export function definedIn(template: string): Set<string> {
  const lists = codeOf(template).flatMap((code) =>
    DEFINED.flatMap((pattern) => [...code.matchAll(pattern)].map((match) => match[1] ?? "")),
  );
  const names = lists.flatMap((list) =>
    list.split(",").map((part) => part.trim().split(/[\s=]/)[0]),
  );
  return new Set([...GIVEN_INSIDE, ...names.filter(Boolean)]);
}

/**
 * Where the formula reads the name as a value: not as an attribute or filter (`.x`, `|x`), not
 * called (`x(`) and not as a keyword (`x=`). For each such place, whether it raises there.
 */
function usesOf(template: string, name: string): boolean[] {
  const uses: boolean[] = [];
  const pattern = new RegExp(`\\b${name}\\b`, "g");
  for (const code of codeOf(template)) {
    for (const match of code.matchAll(pattern)) {
      const before = code.slice(0, match.index).trimEnd();
      const after = code.slice(match.index + name.length).trimStart();
      if (/[.|]$/.test(before) || after.startsWith("(") || /^=(?!=)/.test(after)) continue;
      uses.push(FAILS_AFTER.test(after) || FAILS_BEFORE.test(before));
    }
  }
  return uses;
}

/** Whether the formula reads the name as a value at all. */
export const isRead = (template: string, name: string): boolean =>
  usesOf(template, name).length > 0;

/** Whether one of those places raises when the name is unknown (compare, compute, read into). */
export const failsOn = (template: string, name: string): boolean =>
  usesOf(template, name).some(Boolean);
