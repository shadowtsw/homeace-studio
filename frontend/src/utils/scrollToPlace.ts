/**
 * The one jump to a place on a page (0.17.0, Fund 25): a tile of a blueprint to its place in the
 * flow, a place to its tile. The place ends up fully in view, in the middle of the free area of
 * the scrolling box; one that is taller than the box starts at its top. The free area is the box
 * without its `scroll-padding`, the CSS way to say "a fixed head covers this much".
 *
 * Only the nearest box that really scrolls moves. `scrollIntoView` also moves boxes that merely
 * clip (`overflow: hidden`), which pushes the header of a column out of view.
 */

/** The nearest ancestor that scrolls by itself: it has overflow and lets the user scroll it. */
function scrollParentOf(element: Element): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    const isScrolling = overflowY === "auto" || overflowY === "scroll";
    if (isScrolling && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}

/** A length of the style as pixels; "auto" and anything else that is no pixel value count as 0. */
const pixels = (value: string): number => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** How far the box has to scroll (down is positive) for the place to stand in its free area. */
export function scrollDistanceTo({
  place,
  freeTop,
  freeBottom,
}: {
  place: { top: number; height: number };
  freeTop: number;
  freeBottom: number;
}): number {
  const free = freeBottom - freeTop;
  if (place.height >= free) return place.top - freeTop;
  return place.top + place.height / 2 - (freeTop + free / 2);
}

type ScrollToPlaceOptions = {
  behavior?: ScrollBehavior;
  /** Leaves the page where it is when the place already stands fully in the free area. */
  isOnlyWhenHidden?: boolean;
};

export function scrollToPlace(
  target: Element,
  { behavior = "smooth", isOnlyWhenHidden = false }: ScrollToPlaceOptions = {},
): void {
  const parent = scrollParentOf(target);
  const scroller = parent ?? document.scrollingElement;
  if (!scroller) return;

  const style = parent ? getComputedStyle(parent) : null;
  const box = parent?.getBoundingClientRect();
  const top = box && parent ? box.top + parent.clientTop : 0;
  const height = parent ? parent.clientHeight : window.innerHeight;
  const rect = target.getBoundingClientRect();
  const freeTop = top + pixels(style?.scrollPaddingTop ?? "");
  const freeBottom = top + height - pixels(style?.scrollPaddingBottom ?? "");
  const isInView = rect.top >= freeTop && rect.top + rect.height <= freeBottom;
  if (isOnlyWhenHidden && isInView) return;
  const place = { top: rect.top, height: rect.height };

  scroller.scrollTo({
    top: scroller.scrollTop + scrollDistanceTo({ place, freeTop, freeBottom }),
    behavior,
  });
}
