// Copied from core/blueprints/recipe/placeSteps.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG } from "../import/blueprintFormat";
import { copyTree, isInputRef, isRecord, type Raw } from "../import/tree";

/**
 * The steps of a place for own steps (0.17-Fund 15): how they are read, which steps may become one,
 * and steps filled with an automation's values.
 */

/** An entry that holds nothing: `- ` in YAML, or a text of blanks. */
const isNothing = (item: unknown): boolean =>
  item === undefined || item === null || (typeof item === "string" && item.trim() === "");

/**
 * The steps of a place's value or default as a list: HA takes one step alone, too. An entry that is
 * no mapping stays as it is: among conditions HA takes a formula as a plain text (`"{{ … }}"`), and
 * the next change saves this list, so what is left out here is gone (Session 110, finding 1).
 */
export function listOfSteps(value: unknown): unknown[] {
  return (Array.isArray(value) ? value : [value]).filter((item) => !isNothing(item));
}

/**
 * Steps that would run differently as a place for own steps (review 16.12., finding 7). A place is
 * one step `- sequence: !input x`, and its steps run inside it:
 * - several steps of a `parallel` would run one after another there, not at the same time;
 * - a variable a step sets (`variables`, `response_variable`) would hold only inside the place,
 *   the steps after it would no longer see it (HA: variables are local to their sequence). Steps
 *   inside the step count too (then/else, choose, sequence, parallel, repeat …; owner 16.12.:
 *   "lieber einmal zu viel grau"), down to `MAX_DEPTH`; deeper counts as setting one.
 * Such steps are not made a place; the menu says why (grey with the reason). A `parallel` inside a
 * step stays as it is in a place (its branches still run together), so only the branches of a
 * `parallel` themselves are locked.
 */
export const SLOT_LOCK = {
  parallel: "parallel",
  variables: "variables",
} as const;
export type SlotLock = (typeof SLOT_LOCK)[keyof typeof SLOT_LOCK];

const PARALLEL_KEY = "parallel";
const VARIABLE_KEYS = ["variables", "response_variable"] as const;
/** Values of a step's fields, not steps: a `variables` there is a script's or an event's data. */
const NOT_STEP_KEYS: ReadonlySet<string> = new Set([
  "data",
  "data_template",
  "target",
  "event_data",
  "metadata",
  "fields",
  ...VARIABLE_KEYS,
]);
/** Deeper than any real flow, as in core/flow; a deeper step counts as setting a variable. */
const MAX_DEPTH = 64;

/** The step sets a variable the steps after it can read: HA's `variables` step, an answer kept. */
export function setsVariable(step: unknown): boolean {
  return isRecord(step) && VARIABLE_KEYS.some((key) => key in step);
}

/** The step, or a step inside it at any depth, sets a variable. */
function setsVariableWithin(node: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return true;
  if (Array.isArray(node)) return node.some((item) => setsVariableWithin(item, depth + 1));
  if (!isRecord(node)) return false;
  if (setsVariable(node)) return true;
  return Object.entries(node).some(
    ([key, value]) => !NOT_STEP_KEYS.has(key) && setsVariableWithin(value, depth + 1),
  );
}

/** Why steps cannot become one place: the lock, how many steps say so, and whether only inside. */
export type SlotLockFound = { lock: SlotLock; count: number; isInner: boolean };

/**
 * Why `steps` of the list at `listPath` (dotted) cannot become one place, and how many steps say
 * so; null when they can. `isInner`: no step sets the variable itself, only a step inside it.
 */
export function slotLockOf({
  listPath,
  steps,
}: {
  listPath: string;
  steps: readonly unknown[];
}): SlotLockFound | null {
  if (steps.length > 1 && listPath.split(".").at(-1) === PARALLEL_KEY) {
    return { lock: SLOT_LOCK.parallel, count: steps.length, isInner: false };
  }
  const found = steps.filter((step) => setsVariableWithin(step));
  if (found.length === 0) return null;
  return { lock: SLOT_LOCK.variables, count: found.length, isInner: !found.some(setsVariable) };
}

/**
 * Steps of the recipe as an automation has them: every `!input` replaced by its value ("Blueprint
 * daraus machen": the steps that became a place go back into the automation when it switches over).
 * Null when an ingredient they use has no value.
 */
export function withValues(tree: unknown, values: Raw): unknown {
  let isComplete = true;
  const fill = (node: unknown): unknown => {
    if (isInputRef(node)) {
      const value = Object.prototype.hasOwnProperty.call(values, node[INPUT_TAG])
        ? values[node[INPUT_TAG]]
        : undefined;
      if (value === undefined) isComplete = false;
      return copyTree(value);
    }
    if (Array.isArray(node)) return node.map(fill);
    if (isRecord(node)) {
      return Object.fromEntries(Object.entries(node).map(([key, inner]) => [key, fill(inner)]));
    }
    return node;
  };
  const filled = fill(tree);
  return isComplete ? filled : null;
}
