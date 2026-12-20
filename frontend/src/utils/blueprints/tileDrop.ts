import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import {
  deviceFits,
  entityFits,
  isEmptyFor,
  isMultiple,
  readThingFilter,
} from "@/core/blueprints/import/selectors";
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
  /** It is the open automation or script itself (0.17.2). */
  self: "self",
} as const;
export type TileRefusal = (typeof TILE_REFUSAL)[keyof typeof TILE_REFUSAL];

/** `isMisfit`: the thing does not fit the filter, the marked tile takes it anyway (as a click does). */
export type TileDrop =
  { kind: TileDropKind; value: unknown; isMisfit?: boolean } | { refusal: TileRefusal };

/**
 * What dropping `dragged` onto the tile of `ingredient` does: the new value and its kind, or why
 * not. Things go in like a click in the list (a single field takes it instead, a list adds it);
 * a value that can come from a helper takes the helper in the way the recipe uses it.
 * `isMarked`: it is the marked tile, the one the list belongs to. A click in the list puts in a
 * row that does not fit the filter ("Passt eigentlich nicht"), so that tile takes it by dragging
 * too (0.17-Fund 44); every other tile still refuses it.
 * `selfId`: the open entry (A4), which no tile takes; empty while filling in a new one (A3). A value
 * that names it already stays as it is.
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
  isMarked = false,
  selfId = "",
}: {
  ingredient: Ingredient;
  recipe: Recipe;
  value: unknown;
  home: HomeFacts;
  dragged: TileDragged;
  isMarked?: boolean;
  selfId?: string;
}): TileDrop {
  if (selfId !== "" && dragged.id === selfId) return { refusal: TILE_REFUSAL.self };
  if (isPickable(ingredient)) return thingDrop({ ingredient, value, home, dragged, isMarked });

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
  isMarked,
}: {
  ingredient: Ingredient;
  value: unknown;
  home: HomeFacts;
  dragged: TileDragged;
  isMarked: boolean;
}): TileDrop {
  const wantsDevice = takesDevices(ingredient);
  if (wantsDevice !== (dragged.kind === "device")) return { refusal: TILE_REFUSAL.misfit };

  const filter = readThingFilter(ingredient.selector);
  const known = wantsDevice
    ? home.devices.find((device) => device.id === dragged.id)
    : home.entities.find((entity) => entity.entityId === dragged.id);
  // Only what the home has: the marked tile takes a row that does not fit, never one from nowhere
  if (!known) return { refusal: TILE_REFUSAL.misfit };
  const isFitting = "entityId" in known ? entityFits(known, filter) : deviceFits(known, filter);
  if (!isFitting && !isMarked) return { refusal: TILE_REFUSAL.misfit };
  const flag = isFitting ? {} : { isMisfit: true };

  if (thingIds(value).includes(dragged.id)) return { refusal: TILE_REFUSAL.taken };
  const { selector } = ingredient;
  const filledKind = isMultiple(selector) ? TILE_DROP.add : TILE_DROP.replace;
  return {
    kind: isEmptyFor({ selector, value }) ? TILE_DROP.insert : filledKind,
    value: withThing({ ingredient, value, id: dragged.id }),
    ...flag,
  };
}
