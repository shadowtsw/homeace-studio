import type { RecipePlace } from "./recipeFlow";

/**
 * Whether a place for own steps really stands in the flow: as a lane the steps go into
 * (`- sequence: !input x`, `then: !input x`). An ingredient the flow does not use, or uses only in
 * a formula or a variable (`variables: { extra: !input x }`), has none: its tile and its list take
 * nothing and say "wird im Ablauf nicht benutzt" (0.17.0, Fund 26, questions 1 and 2).
 *
 * The one rule for the tile and the list of a place; `places` from `useRecipeFlow`.
 */
export function hasLaneIn(places: readonly RecipePlace[], key: string): boolean {
  return places.some((place) => place.key === key && place.isLane === true);
}
