import type { Ref } from "vue";

import * as placeId from "@/utils/blueprints/placeId";

import type { TileWindow } from "./useRecipePlaces";
import type { useRecipeShow } from "./useRecipeShow";

type UseRecipeTilesOptions = {
  marked: Ref<string | null>;
  markedFixed: Ref<string | null>;
  tileWindow: Ref<TileWindow | null>;
  /** Filling in: no window at a tile, and a click on the marked tile does nothing. */
  isFilling: () => boolean;
  show: Pick<
    ReturnType<typeof useRecipeShow>,
    "forgetPlace" | "pointAtFirst" | "showIngredient" | "showFixed" | "pickedPlace" | "scrollTo"
  >;
};

/**
 * What a click on a tile or on a place does on a recipe page (0.17.0, Fund 25): a click on an
 * ingredient's tile only marks it and leaves the flow where it is; the flow moves only for "Zur
 * Stelle" on the tile (`jumpToTile`), or when a place in the flow is clicked and the card follows.
 */
export function useRecipeTiles({
  marked,
  markedFixed,
  tileWindow,
  isFilling,
  show,
}: UseRecipeTilesOptions) {
  /** A tile: mark it, open its window (not while filling in); the flow stays. */
  function openTile({ key, anchor }: { key: string; anchor: HTMLElement }): void {
    if (isFilling() && marked.value === key) return;
    if (marked.value !== key) show.forgetPlace();
    marked.value = key;
    markedFixed.value = null;
    tileWindow.value = isFilling() ? null : { id: placeId.ingredient(key), anchor };
  }

  /** "Zur Stelle" on a tile: marks it, closes its window, jumps to the first place, every time. */
  function jumpToTile(key: string): void {
    marked.value = key;
    markedFixed.value = null;
    tileWindow.value = null;
    show.showIngredient(key);
  }

  /**
   * A row let go on the tile of a place for own steps (Fund 26): marked, its first place the current
   * one, so a folded flow and the steps around the place open for the view; nothing scrolls.
   */
  function markForDrop(key: string): void {
    marked.value = key;
    markedFixed.value = null;
    tileWindow.value = null;
    show.pointAtFirst(key);
  }

  /** A fixed value's tile: mark it, its window, the flow shows its step. */
  function openFixedTile({ path, anchor }: { path: string; anchor: HTMLElement }): void {
    marked.value = null;
    markedFixed.value = path;
    tileWindow.value = { id: placeId.fixed(path), anchor };
    show.showFixed(path);
  }

  /** A place in the flow: mark its ingredient, the card scrolls to its tile; no window. */
  function pickPlace({ key, blockId }: { key: string; blockId: string }): void {
    marked.value = key;
    markedFixed.value = null;
    show.pickedPlace({ key, blockId });
    tileWindow.value = null;
    show.scrollTo(`[data-tile="${CSS.escape(key)}"]`);
  }

  /** A fixed value in the flow: its tile is marked (the flow editor opens its value). */
  function pickFixed({ path }: { path: string; blockId: string }): void {
    marked.value = null;
    markedFixed.value = path;
    tileWindow.value = null;
    show.scrollTo(`[data-fixed-tile="${CSS.escape(path)}"]`);
  }

  return { openTile, jumpToTile, markForDrop, openFixedTile, pickPlace, pickFixed };
}
