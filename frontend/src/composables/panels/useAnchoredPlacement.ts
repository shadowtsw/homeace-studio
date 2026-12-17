import { useEventListener, useMutationObserver, useResizeObserver } from "@vueuse/core";
import { computed, ref, watch, type Ref } from "vue";

/** Distance to the anchor and to the window edges, in px. */
const GAP = 6;
const EDGE = 12;

type UseAnchoredPlacementOptions = {
  panel: Ref<HTMLElement | null>;
  anchor: Ref<HTMLElement>;
  /** True where the panel is a sheet at the bottom instead (phones): then it is not placed. */
  isSheet: Ref<boolean>;
};

/**
 * The anchor's box, or null when it has none: taken off the page (its tile is drawn anew in another
 * group) or hidden (a folded group). Its box is 0,0 then, the top left corner of the window.
 */
function boxOf(anchor: HTMLElement): DOMRect | null {
  if (!anchor.isConnected) return null;
  const box = anchor.getBoundingClientRect();
  return box.width === 0 && box.height === 0 ? null : box;
}

/**
 * Keeps a fixed panel next to the element it belongs to: below it if there is room, otherwise
 * above, always inside the window. Follows window resizes, scrolling (also of inner panes), the
 * panel growing after it opened, a new anchor, and the anchor growing or moving among its
 * neighbours. An anchor without a box never sends the panel into the corner (0.17.0, Fund 35): the
 * panel stays where it was until it has an anchor again; the page closes it when its thing is gone.
 */
export function useAnchoredPlacement({ panel, anchor, isSheet }: UseAnchoredPlacementOptions) {
  const position = ref<{ left: number; top: number } | null>(null);

  function place(): void {
    const element = panel.value;
    const anchorBox = boxOf(anchor.value);

    if (!element || !anchorBox) return;

    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const left = Math.max(EDGE, Math.min(anchorBox.left, window.innerWidth - width - EDGE));
    const below = anchorBox.bottom + GAP;
    const fitsBelow = below + height <= window.innerHeight - EDGE;
    const preferred = fitsBelow ? below : anchorBox.top - height - GAP;
    // Also when the anchor sits low on a short window: the panel stays inside it.
    const top = Math.max(EDGE, Math.min(preferred, window.innerHeight - height - EDGE));

    position.value = { left, top };
  }

  useEventListener(window, "resize", place);
  // An inner pane scrolls; the panel follows its anchor.
  useEventListener(window, "scroll", place, { capture: true, passive: true });
  // The content grows after opening (entities load, a criterion opens); stay inside the window.
  useResizeObserver(panel, place);
  // The page hangs it at another element (a tile now in another group of the recipe card)
  watch(anchor, place, { flush: "post" });
  // The anchor grows (a longer name wraps) or moves among its neighbours ("Nach vorne"): no scroll
  // or resize tells, so watch its size and the row it stands in.
  useResizeObserver(anchor, place);
  useMutationObserver(() => anchor.value.parentElement, place, { childList: true });

  const positionStyle = computed(() =>
    isSheet.value || !position.value
      ? undefined
      : { left: `${position.value.left}px`, top: `${position.value.top}px` },
  );

  return { place, positionStyle };
}
