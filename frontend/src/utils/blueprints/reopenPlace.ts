import { valueAt } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { OwnDraft } from "@/stores/ownBlueprintStore";

type Earlier = [key: string, fixed: OwnDraft["was"][string]];

/**
 * A fixed value going back to an ingredient (Fest → Optional / Pflicht): the ingredient it was
 * before, when it was one, and every place that opens together with it (all places of that
 * ingredient still in the flow, else just this one).
 */
export function reopenPaths(
  draft: Pick<OwnDraft, "was">,
  recipe: Recipe,
  path: string,
): { earlier: Earlier | undefined; paths: string[] } {
  const earlier = Object.entries(draft.was).find(([, item]) => item.paths.includes(path));
  const paths = earlier
    ? earlier[1].paths.filter((place) => valueAt(recipe.flow, place) !== undefined)
    : [path];
  return { earlier, paths };
}

/**
 * The places that would open together hold different values by now (one was changed while fixed):
 * one ingredient has one value, so it cannot open (review 16.12., finding 15). The menu and the
 * drop places say so before the click.
 */
export function hasDifferentValues(
  draft: Pick<OwnDraft, "was" | "recipe"> | null | undefined,
  path: string,
): boolean {
  if (!draft) return false;
  const { paths } = reopenPaths(draft, draft.recipe, path);
  const values = paths.map((place) => JSON.stringify(valueAt(draft.recipe.flow, place)));
  return new Set(values).size > 1;
}
