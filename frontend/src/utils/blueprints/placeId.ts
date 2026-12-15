/**
 * The id of a place on a recipe page (an own blueprint's card and its window): `in:<key>` for an
 * ingredient, `fx:<path>` for a fixed value. One place for the two prefixes, so no page cuts them
 * off by counting characters. Imported as a whole (`import * as placeId`): `placeId.keyOf(id)`.
 */
const INGREDIENT_PREFIX = "in:";
const FIXED_PREFIX = "fx:";

export const ingredient = (key: string): string => `${INGREDIENT_PREFIX}${key}`;
export const fixed = (path: string): string => `${FIXED_PREFIX}${path}`;

export const isIngredient = (id: string): boolean => id.startsWith(INGREDIENT_PREFIX);
export const isFixed = (id: string): boolean => id.startsWith(FIXED_PREFIX);

/** What follows the prefix: the ingredient's key or the fixed value's path. */
export const keyOf = (id: string): string => id.slice(id.indexOf(":") + 1);
