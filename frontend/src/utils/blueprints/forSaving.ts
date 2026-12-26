import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { withTriggerBridges } from "@/core/blueprints/recipe/triggerBridges";

/**
 * The recipe as it is sent: the source link in its stored form (storedSourceUrl), and an ingredient a
 * trigger's formula reads where Home Assistant finds it (`withTriggerBridges`).
 */
export function forSaving(recipe: Recipe): Recipe {
  const sourceUrl = ownSourceUrl(recipe.sourceUrl);
  const isStored = sourceUrl === null || sourceUrl === recipe.sourceUrl;
  return withTriggerBridges(isStored ? recipe : { ...recipe, sourceUrl });
}
