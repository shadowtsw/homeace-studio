import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { fetchOwnVersion, type BlueprintRef } from "@/services/blueprintsService";
import { blueprintKey } from "@/utils/blueprints/blueprintList";

/**
 * Recipes per version of own blueprints, read once; part of `blueprintVersionsStore`. A failure is
 * not kept (the next opening asks again), and a changed version list drops them (`forget`): a
 * blueprint made anew under the same name starts at 1 again.
 */
export function createVersionRecipes() {
  const recipes = new Map<string, Promise<Recipe | null>>();

  /** null when it cannot be read. */
  function read(target: BlueprintRef, number: number): Promise<Recipe | null> {
    const key = `${blueprintKey(target)}#${number}`;
    let known = recipes.get(key);
    if (!known) {
      known = fetchOwnVersion(target, number).catch(() => {
        recipes.delete(key);
        return null;
      });
      recipes.set(key, known);
    }
    return known;
  }

  function forget(target: BlueprintRef): void {
    for (const key of recipes.keys()) {
      if (key.startsWith(`${blueprintKey(target)}#`)) recipes.delete(key);
    }
  }

  return { read, forget };
}
