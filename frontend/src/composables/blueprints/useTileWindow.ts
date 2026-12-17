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
 * top left corner.
 */
export function useTileWindow({ root, reveal }: UseTileWindowOptions) {
  const tileWindow = ref<TileWindow | null>(null);

  /** Opens the window at the tile of a place, once the card shows it. */
  function openWindowAt(id: string, { isNameFocused = false } = {}): void {
    // After the card has drawn the change; the group it opens is drawn one tick later
    void nextTick(async () => {
      reveal(id);
      await nextTick();
      const key = CSS.escape(placeId.keyOf(id));
      const attribute = placeId.isIngredient(id) ? "data-tile" : "data-fixed-tile";
      const anchor = root.value?.querySelector<HTMLElement>(`[${attribute}="${key}"]`);
      if (!anchor) return;
      scrollToPlace(anchor, { behavior: "instant" });
      tileWindow.value = { id, anchor, isNameFocused };
    });
  }

  return { tileWindow, openWindowAt };
}
