import { useEventListener } from "@vueuse/core";

/** Pixels the anchor may drift before the panel counts it as moved (sub-pixel layout, rounding). */
export const ANCHOR_MOVE_TOLERANCE_PX = 4;

type CloseWhenAnchorMovesOptions = {
  /** The element the fixed panel belongs to. */
  anchor: () => HTMLElement;
  /** True for a scroll that must never close the panel (inside the panel, right after a drop). */
  isIgnored: (event: Event) => boolean;
  onClose: () => void;
};

/**
 * A fixed panel closes when the page scrolls its anchor away, not on every scroll event. A scroll
 * that began before the right click reports itself 13 to 45 ms after it (0.17.3, Fall 94, diagnosed
 * 17.12.): the anchor has not moved then, so the menu stays. Measures the anchor once, when the
 * panel opens, and compares at every scroll. An anchor gone from the page has no box (all zeros)
 * and counts as moved.
 */
export function useCloseWhenAnchorMoves({
  anchor,
  isIgnored,
  onClose,
}: CloseWhenAnchorMovesOptions): void {
  const opened = anchor().getBoundingClientRect();

  function hasMoved(): boolean {
    const now = anchor().getBoundingClientRect();
    return (
      Math.abs(now.left - opened.left) > ANCHOR_MOVE_TOLERANCE_PX ||
      Math.abs(now.top - opened.top) > ANCHOR_MOVE_TOLERANCE_PX
    );
  }

  useEventListener(
    document,
    "scroll",
    (event: Event) => {
      if (!isIgnored(event) && hasMoved()) onClose();
    },
    { capture: true, passive: true },
  );
}
