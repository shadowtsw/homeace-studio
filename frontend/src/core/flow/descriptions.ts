// Copied from core/flow/descriptions.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * A block's description (0.17.0, Fund 17): HA's `alias` of a trigger, condition or action, which
 * HA's own editor calls "Umbenennen". HomeAce lets the user type one line of plain text; the
 * backend checks every new or changed one again before it goes to HA.
 */

/** At most this many characters (the frontend says so while typing; nothing is cut). */
export const DESCRIPTION_MAX_LENGTH = 100;

const ALIAS_KEY = "alias";
/** Values of a block's fields, not blocks: an `alias` there is no description. */
const NOT_BLOCKS: ReadonlySet<string> = new Set([
  "data",
  "data_template",
  // An event's data and a new trigger's options (review 16.12., finding 20)
  "event_data",
  "options",
  "target",
  "variables",
  "trigger_variables",
  "metadata",
  "response_variable",
  "blueprint",
  "use_blueprint",
  "fields",
]);
/** Deeper than any real flow; a deeper tree is not walked further. */
const MAX_DEPTH = 64;

/** A description that would not pass: where it is and why. */
export type DescriptionProblem = {
  /** Dotted place of the block ("actions.2.then.0"). */
  path: string;
  reason: "notText" | "tooLong" | "lineBreak";
};

/** Every description in a flow with its place; the flow's own name (the root `alias`) is none. */
function descriptionsIn(config: unknown): { path: string; value: unknown }[] {
  const found: { path: string; value: unknown }[] = [];
  const visit = (node: unknown, path: string[], depth: number): void => {
    if (depth > MAX_DEPTH || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, [...path, String(index)], depth + 1));
      return;
    }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === ALIAS_KEY && path.length > 0) found.push({ path: path.join("."), value });
      else if (!NOT_BLOCKS.has(key)) visit(value, [...path, key], depth + 1);
    }
  };
  visit(config, [], 0);

  return found;
}

/** Why a description cannot be taken; null when it can. A number HA takes as text (`cv.string`). */
function problemOf(value: unknown): DescriptionProblem["reason"] | null {
  if (typeof value === "number" && Number.isFinite(value)) return null;
  if (typeof value !== "string") return "notText";
  if (/[\r\n]/.test(value)) return "lineBreak";
  if (value.length > DESCRIPTION_MAX_LENGTH) return "tooLong";
  return null;
}

/**
 * The descriptions in `config` that are new (not in `before` with the same value anywhere,
 * compared as JSON) and are no single line of at most `DESCRIPTION_MAX_LENGTH` characters. One
 * written in HA stays as it is, also a number or where its block moved: only what the user typed in
 * HomeAce is held to the limit (review 16.12., finding 20: before, only text counted as known, so
 * an untouched `alias: 2024` stopped saving).
 *
 * @example
 * newDescriptionProblems({ config: { actions: [{ alias: "x".repeat(101) }] }, before: {} })
 * // → [{ path: "actions.0", reason: "tooLong" }]
 */
export function newDescriptionProblems({
  config,
  before,
}: {
  config: unknown;
  before: unknown;
}): DescriptionProblem[] {
  const known = new Set(descriptionsIn(before).map(({ value }) => JSON.stringify(value)));

  return descriptionsIn(config).flatMap(({ path, value }) => {
    if (known.has(JSON.stringify(value))) return [];
    const reason = problemOf(value);
    return reason ? [{ path, reason }] : [];
  });
}
