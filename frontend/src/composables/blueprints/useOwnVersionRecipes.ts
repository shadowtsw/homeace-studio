import { computed, reactive, watch, type ComputedRef } from "vue";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { fetchOwnVersion, type BlueprintRef } from "@/services/blueprintsService";

/**
 * The recipes of an own blueprint's versions in the version dialog, each read once while it is
 * open: `wanted` the numbers to read (unknown or below 1 are left out), `needed` those the dialog
 * shows now; it is loading or failed while one of these is.
 */
export function useOwnVersionRecipes({
  target,
  wanted,
  needed,
}: {
  target: () => BlueprintRef;
  wanted: () => (number | undefined)[];
  needed: ComputedRef<number[]>;
}) {
  const recipes = reactive(new Map<number, Recipe | "loading" | "error">());

  function recipeOf(number: number): Recipe | null {
    const known = recipes.get(number);
    return known && known !== "loading" && known !== "error" ? known : null;
  }

  watch(
    wanted,
    (numbers) => {
      for (const number of numbers) {
        if (typeof number !== "number" || number < 1 || recipes.has(number)) continue;
        recipes.set(number, "loading");
        fetchOwnVersion(target(), number).then(
          (recipe) => recipes.set(number, recipe),
          () => recipes.set(number, "error"),
        );
      }
    },
    { immediate: true },
  );

  const isLoading = computed(() =>
    needed.value.some((number) => recipes.get(number) === "loading"),
  );
  const loadError = computed(() => needed.value.some((number) => recipes.get(number) === "error"));

  return { recipeOf, isLoading, loadError };
}
