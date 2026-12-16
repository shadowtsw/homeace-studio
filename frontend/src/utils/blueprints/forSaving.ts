import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import type { Recipe } from "@/core/blueprints/recipe/recipe";

/** The recipe as it is sent: the source link in its stored form (storedSourceUrl). */
export function forSaving(recipe: Recipe): Recipe {
  const sourceUrl = ownSourceUrl(recipe.sourceUrl);
  return sourceUrl === null || sourceUrl === recipe.sourceUrl ? recipe : { ...recipe, sourceUrl };
}
