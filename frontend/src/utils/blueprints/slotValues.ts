import { withValues } from "@/core/blueprints/recipe/ownEdit";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";

/**
 * The steps an automation keeps in a new place for own steps when it is switched over: every
 * `!input` filled with its value (`withValues`). Formulas of these steps read ingredients through
 * bridge variables (`states(temperatur)`); an ingredient that left with the steps takes its bridge
 * along, so a `variables` step in front gives each such variable the value it had (review 16.12.,
 * finding 12). Null when a value is missing.
 */
export function slotValues({
  steps,
  values,
  dropped,
}: {
  steps: unknown[];
  values: Raw;
  dropped: Ingredient[];
}): unknown[] | null {
  const filled = withValues(steps, values);
  if (!Array.isArray(filled)) return null;
  const variables: Raw = {};
  for (const ingredient of dropped) {
    for (const bridge of ingredient.bridges ?? []) {
      if (Object.prototype.hasOwnProperty.call(values, ingredient.key)) {
        variables[bridge.variable] = values[ingredient.key];
      }
    }
  }
  return Object.keys(variables).length > 0 ? [{ variables }, ...filled] : filled;
}
