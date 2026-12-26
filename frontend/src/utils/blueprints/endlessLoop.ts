import { placesOf } from "@/core/blueprints/recipe/ownEdit";
import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import { isEmptyValue } from "@/core/blueprints/import/tree";

/**
 * A place for own conditions that stands as the condition of "Wiederholen, solange"
 * (`while: !input key`) and gives it none: HA repeats the steps until it stops the run after
 * 10 000 rounds (`REPEAT_TERMINATE_ITERATIONS` in HA 2026.12.3; 0.17.3, Fund 85 d). The same as an
 * empty "solange" in the flow editor (`emptyListNoteOf`); "Wiederholen bis" without a condition
 * runs once and says nothing there either. `value`: the value set, undefined for none (HA takes the
 * default then). A required place without one is said as missing instead.
 */
export function isEndlessLoopPlace({
  recipe,
  ingredient,
  value,
}: {
  recipe: Recipe;
  ingredient: Ingredient;
  value: unknown;
}): boolean {
  if (ingredient.role === INGREDIENT_ROLE.required) return false;
  if (!isEmptyValue(value === undefined ? ingredient.default : value)) return false;
  return placesOf(recipe, ingredient.key).some((path) => path.split(".").at(-1) === "while");
}
