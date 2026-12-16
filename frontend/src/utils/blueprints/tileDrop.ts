import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { deviceFits, entityFits, readThingFilter } from "@/core/blueprints/import/selectors";
import { isEmptyValue } from "@/core/blueprints/import/tree";

import { isPickable, takesDevices, thingIds, withThing } from "./fillValues";
import { helperIdOf, helperUseOf, helperValue } from "./helperValues";

/**
 * A row of the fill list dropped onto a tile (0.17-Fund 2): the same value a click in the list
 * gives, only onto the tile under the pointer instead of the marked one.
 */

/** What is dragged: an entity of the list, or a device (by its device ID). */
export type TileDragged = { kind: "entity" | "device"; id: string };

export const TILE_DROP = {
  /** The tile was empty. */
  insert: "insert",
  /** A single value is replaced. */
  replace: "replace",
  /** One more in a list. */
  add: "add",
} as const;
export type TileDropKind = (typeof TILE_DROP)[keyof typeof TILE_DROP];

export const TILE_REFUSAL = {
  /** It is in there already. */
  taken: "taken",
  /** It does not fit what the tile asks for (another kind, filter, a device for an entity). */
  misfit: "misfit",
  /** The tile takes nothing from the list (a number without helpers, a text …). */
  noThing: "noThing",
} as const;
export type TileRefusal = (typeof TILE_REFUSAL)[keyof typeof TILE_REFUSAL];

export type TileDrop = { kind: TileDropKind; value: unknown } | { refusal: TileRefusal };

/**
 * What dropping `dragged` onto the tile of `ingredient` does: the new value and its kind, or why
 * not. Things go in like a click in the list (a single field takes it instead, a list adds it);
 * a value that can come from a helper takes the helper in the way the recipe uses it.
 *
 * @example tileDropFor({ ingredient: motion, recipe, value: undefined, home, dragged: { kind: "entity", id: "binary_sensor.hall" } })
 *   // { kind: "insert", value: "binary_sensor.hall" }
 */
export function tileDropFor({
  ingredient,
  recipe,
  value,
  home,
  dragged,
}: {
  ingredient: Ingredient;
  recipe: Recipe;
  value: unknown;
  home: HomeFacts;
  dragged: TileDragged;
}): TileDrop {
  if (isPickable(ingredient)) return thingDrop({ ingredient, value, home, dragged });

  const use = helperUseOf({ recipe, ingredient });
  if (!use) return { refusal: TILE_REFUSAL.noThing };
  // A helper is an entity; a device never stands in for a value
  if (dragged.kind !== "entity") return { refusal: TILE_REFUSAL.misfit };
  const next = helperValue({ field: ingredient.field, entityId: dragged.id, as: use.as });
  if (next === null) return { refusal: TILE_REFUSAL.misfit };
  if (helperIdOf({ field: ingredient.field, value }) === dragged.id) {
    return { refusal: TILE_REFUSAL.taken };
  }
  return { kind: isEmptyValue(value) ? TILE_DROP.insert : TILE_DROP.replace, value: next };
}

function thingDrop({
  ingredient,
  value,
  home,
  dragged,
}: {
  ingredient: Ingredient;
  value: unknown;
  home: HomeFacts;
  dragged: TileDragged;
}): TileDrop {
  const wantsDevice = takesDevices(ingredient);
  if (wantsDevice !== (dragged.kind === "device")) return { refusal: TILE_REFUSAL.misfit };

  const filter = readThingFilter(ingredient.selector);
  const isFitting = wantsDevice
    ? home.devices.some((device) => device.id === dragged.id && deviceFits(device, filter))
    : home.entities.some((entity) => entity.entityId === dragged.id && entityFits(entity, filter));
  if (!isFitting) return { refusal: TILE_REFUSAL.misfit };

  const ids = thingIds(value);
  if (ids.includes(dragged.id)) return { refusal: TILE_REFUSAL.taken };
  const next = withThing({ ingredient, value, id: dragged.id });
  if (ids.length === 0) return { kind: TILE_DROP.insert, value: next };
  return {
    kind: thingIds(next).length > ids.length ? TILE_DROP.add : TILE_DROP.replace,
    value: next,
  };
}
