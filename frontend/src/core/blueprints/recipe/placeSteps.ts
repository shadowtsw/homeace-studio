// Copied from core/blueprints/recipe/placeSteps.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG } from "../import/blueprintFormat";
import { copyTree, isInputRef, isRecord, type Raw } from "../import/tree";

/**
 * The steps of a place for own steps (0.17-Fund 15): which steps may become one, and steps filled
 * with an automation's values.
 */

/**
 * Steps that would run differently as a place for own steps (review 16.12., finding 7). A place is
 * one step `- sequence: !input x`, and its steps run inside it:
 * - several steps of a `parallel` would run one after another there, not at the same time;
 * - a variable a step sets (`variables`, `response_variable`) would hold only inside the place,
 *   the steps after it would no longer see it (HA: variables are local to their sequence).
 * Such steps are not made a place; the menu says why (grey with the reason).
 */
export const SLOT_LOCK = {
  parallel: "parallel",
  variables: "variables",
} as const;
export type SlotLock = (typeof SLOT_LOCK)[keyof typeof SLOT_LOCK];

const PARALLEL_KEY = "parallel";
const VARIABLE_KEYS = ["variables", "response_variable"] as const;

/** The step sets a variable the steps after it can read: HA's `variables` step, an answer kept. */
export function setsVariable(step: unknown): boolean {
  return isRecord(step) && VARIABLE_KEYS.some((key) => key in step);
}

/**
 * Why `steps` of the list at `listPath` (dotted) cannot become one place, and how many steps say
 * so; null when they can.
 */
export function slotLockOf({
  listPath,
  steps,
}: {
  listPath: string;
  steps: readonly unknown[];
}): { lock: SlotLock; count: number } | null {
  if (steps.length > 1 && listPath.split(".").at(-1) === PARALLEL_KEY) {
    return { lock: SLOT_LOCK.parallel, count: steps.length };
  }
  const count = steps.filter(setsVariable).length;
  return count > 0 ? { lock: SLOT_LOCK.variables, count } : null;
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
