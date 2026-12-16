// Copied from core/blueprints/form/blueprintDryRun.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { DryRunInput } from "../../dryrun/dryrunFormat";
import type { BlueprintModel } from "../import/blueprintFormat";
import { variablesIn } from "../import/formulas";
import type { Recipe } from "../recipe/recipe";
import { substitute } from "./substitute";
import { hasOwn, type Raw } from "../import/tree";

/**
 * The dry run for blueprints: the engine (`core/dryrun`) runs configs, not blueprints, so a
 * blueprint automation is filled in first, as HA does it. Up to 0.16 the dry run ended such an
 * automation with the outcome `blueprint`.
 */
export function dryRunInputForBlueprint({
  blueprint,
  values,
  own,
  ...rest
}: {
  blueprint: BlueprintModel;
  values: Raw;
  own?: Raw;
} & Omit<DryRunInput, "config">): { input: DryRunInput | null; missing: string[] } {
  const filled = substitute({
    body: blueprint.body,
    inputs: blueprint.inputs,
    sections: blueprint.sections,
    values,
    own: own ?? {},
  });
  if (!filled.config) return { input: null, missing: filled.missing };
  return { input: { ...rest, config: filled.config }, missing: [] };
}

/**
 * "Ergebnis jetzt" (pool #7): what a formula of a recipe gives right now. Only HA can render it, so
 * this answers what to send to WS `render_template`: the template and the variables it reads, with
 * the ingredients' values (or their defaults). `missing` names ingredients it reads that have no
 * value yet; the frontend says so instead of asking HA.
 */
export function liveResultRequest({
  template,
  recipe,
  values,
}: {
  template: string;
  recipe: Recipe;
  values: Raw;
}): { template: string; variables: Raw; missing: string[] } {
  const reads = new Set(variablesIn(template));
  const variables: Raw = {};
  const missing: string[] = [];

  for (const ingredient of recipe.ingredients) {
    const names = (ingredient.bridges ?? [])
      .map((bridge) => bridge.variable)
      .filter((name) => reads.has(name));
    if (names.length === 0) continue;

    const hasValue = hasOwn(values, ingredient.key);
    if (!hasValue && ingredient.role !== "optional") {
      missing.push(ingredient.key);
      continue;
    }
    const value = hasValue ? values[ingredient.key] : (ingredient.default ?? null);
    for (const name of names) variables[name] = value;
  }
  return { template, variables, missing };
}
