import { nextTick, ref, type Ref } from "vue";

import { scrollToPlace } from "@/utils/scrollToPlace";
import * as placeId from "@/utils/blueprints/placeId";

/** The window at a tile of the recipe card: `in:<key>` or `fx:<path>`. */
export type TileWindow = { id: string; anchor: HTMLElement; isNameFocused?: boolean };

type UseTileWindowOptions = {
  root: Ref<HTMLElement | null>;
  /** Opens the folded group of the card the place's tile stands in (`RecipeCard.reveal`). */
  reveal: (id: string) => void;
};

/**
 * The window at a tile of the recipe card: `in:<key>` or `fx:<path>`. Opening it at a place goes
 * one way, also when its tile just moved to another group of the card with the window open
 * (Pflicht, Optional, Fest; Fund 35): open the group the tile stands in now, bring the tile into
 * view, hang the window at it. Never at the old tile: it left the page, and its box is the window's
 * top left corner. A tile that moved without its window goes the same way, minus the window: its
 * group opens, and the page only moves when the tile stands out of view.
 */
export function useTileWindow({ root, reveal }: UseTileWindowOptions) {
  const tileWindow = ref<TileWindow | null>(null);

  /** The tile of a place, its group opened first; called after the card has drawn the change. */
  async function tileOf(id: string): Promise<HTMLElement | null> {
    reveal(id);
    // The group it opens is drawn one tick later
    await nextTick();
    const key = CSS.escape(placeId.keyOf(id));
    const attribute = placeId.isIngredient(id) ? "data-tile" : "data-fixed-tile";
    return root.value?.querySelector<HTMLElement>(`[${attribute}="${key}"]`) ?? null;
  }

  /** Opens the window at the tile of a place, once the card shows it. */
  function openWindowAt(id: string, { isNameFocused = false } = {}): void {
    void nextTick(async () => {
      const anchor = await tileOf(id);
      if (!anchor) return;
      scrollToPlace(anchor, { behavior: "instant" });
      tileWindow.value = { id, anchor, isNameFocused };
    });
  }

  /** Shows the tile of a place that moved to another group without its window (Fund 35). */
  function showTileAt(id: string): void {
    void nextTick(async () => {
      const tile = await tileOf(id);
      if (tile) scrollToPlace(tile, { behavior: "instant", isOnlyWhenHidden: true });
    });
  }

  return { tileWindow, openWindowAt, showTileAt };
}
