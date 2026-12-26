// Copied from core/blueprints/recipe/triggerBridges.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { FIELD_KIND, INPUT_TAG } from "../import/blueprintFormat";
import { variablesIn } from "../import/formulas";
import { isInputRef, isTemplate, own, walk } from "../import/tree";
import type { IngredientBridge, Recipe } from "./recipe";

/** What HA computes before `variables` exist: it knows `trigger_variables` only. */
const EARLY_KEYS = ["triggers", "trigger", "trigger_variables"];

/**
 * The bridges a flow needs whose formulas were changed by hand (0.17.2, Fund 77): a trigger's formula
 * that reads an ingredient only finds it in `trigger_variables`. In `variables` the name is unknown
 * to it, HA says nothing and the automation never starts again. Everything after the trigger reads
 * `trigger_variables` too, so the bridge moves instead of standing twice, like in `makeIngredient`.
 */
export function withTriggerBridges(recipe: Recipe): Recipe {
  const early = earlyVariables(recipe);
  const isLate = ({ variable, isTriggerVariable }: IngredientBridge): boolean =>
    !isTriggerVariable && early.has(variable);
  if (!recipe.ingredients.some(({ bridges }) => bridges?.some(isLate))) return recipe;

  const ingredients = recipe.ingredients.map((item) => {
    if (!item.bridges?.some(isLate)) return item;
    const moved = item.bridges.map((bridge) =>
      isLate(bridge) ? { variable: bridge.variable, isTriggerVariable: true } : bridge,
    );
    // One that stood in both lists stands in `trigger_variables` once
    const bridges = moved.filter(
      ({ variable }, index) => moved.findIndex((one) => one.variable === variable) === index,
    );
    return { ...item, bridges };
  });
  return { ...recipe, ingredients };
}

/** The variables read before `variables` exist, also in what a place for own triggers starts with. */
function earlyVariables({ flow, ingredients }: Recipe): Set<string> {
  const names = new Set<string>();
  const places = new Set<string>();
  const read = (tree: unknown): void =>
    walk(tree, (value) => {
      if (isTemplate(value)) variablesIn(value).forEach((name) => names.add(name));
      if (isInputRef(value)) places.add(value[INPUT_TAG]);
    });
  for (const key of EARLY_KEYS) read(own(flow, key));
  for (const item of ingredients) {
    if (item.field === FIELD_KIND.slot && places.has(item.key)) read(item.default);
  }
  return names;
}
