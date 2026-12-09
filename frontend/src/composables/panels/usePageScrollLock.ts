import { useEventListener } from "@vueuse/core";
import { toValue, type MaybeRefOrGetter } from "vue";

/**
 * Put this attribute on the list inside an open panel that may still scroll (or on the panel itself
 * when several parts of it scroll). An attribute instead of a selector per panel, because panels
 * nest (the icon search inside the label picker) and each lock must let the other's list scroll.
 * `base.css` gives it `overscroll-behavior: contain`, so a finger at its end does not move the page.
 */
export const OWN_SCROLL_ATTRIBUTE = "data-own-scroll";

/** A scroll smaller than this is no scroll (sub-pixel rounding of zoomed pages). */
const EDGE_PX = 1;

type Axis = "x" | "y";

/** True when `element` itself scrolls along `axis` and has room left in the direction of `delta`. */
function canScroll(element: Element, axis: Axis, delta: number): boolean {
  const style = getComputedStyle(element);
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  if (overflow !== "auto" && overflow !== "scroll") return false;
  if (axis === "y") {
    const room = element.scrollHeight - element.clientHeight;
    if (room <= EDGE_PX) return false;
    return delta < 0 ? element.scrollTop > EDGE_PX : element.scrollTop < room - EDGE_PX;
  }
  const room = element.scrollWidth - element.clientWidth;
  if (room <= EDGE_PX) return false;
  return delta < 0 ? element.scrollLeft > EDGE_PX : element.scrollLeft < room - EDGE_PX;
}

/**
 * Whether the scroll stays inside the panel: something from the pointer up to the panel's own list
 * can still move that way. At the end of the list, or in a list too short to scroll, the browser
 * would hand the scroll on to whatever lies behind (0.17-Fund 6); `overscroll-behavior` alone does
 * not stop that while a list has nothing to scroll.
 */
function staysInside({
  target,
  root,
  axis,
  delta,
}: {
  target: Element;
  root: Element;
  axis: Axis;
  delta: number;
}): boolean {
  if (delta === 0) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (canScroll(node, axis, delta)) return true;
    if (node === root) return false;
  }
  return false;
}

/**
 * While a panel is open, the page behind it does not scroll with the wheel or a finger: a mouse that
 * slips off the panel's list would otherwise move the page while the panel stays where it is (owner's
 * feedback on dummy v34), and scrolling past the end of the list would move the page too (0.17-Fund
 * 6: „das sollte einfach den scroll des darunter liegenden contents verhindern“). Only lists marked
 * with OWN_SCROLL_ATTRIBUTE scroll, and only as far as they go. Scrolling by scrollbar or keyboard is
 * not blocked; the panels close on that as before. Ctrl+wheel and two fingers still zoom.
 *
 * `isActive` for panels that stay mounted while closed (a dropdown inside its field); panels that only
 * exist while open leave it out.
 */
export function usePageScrollLock(isActive: MaybeRefOrGetter<boolean> = true): void {
  let touchX = 0;
  let touchY = 0;

  /** Lets the event through only while it scrolls something inside the nearest own list. */
  function decide({
    event,
    deltaX,
    deltaY,
  }: {
    event: Event;
    deltaX: number;
    deltaY: number;
  }): void {
    if (!toValue(isActive)) return;
    const target = event.target instanceof Element ? event.target : null;
    const root = target?.closest(`[${OWN_SCROLL_ATTRIBUTE}]`);
    if (!target || !root) {
      event.preventDefault();
      return;
    }
    const axis: Axis = Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y";
    const delta = axis === "x" ? deltaX : deltaY;
    if (!staysInside({ target, root, axis, delta })) event.preventDefault();
  }

  function onWheel(event: WheelEvent): void {
    if (event.ctrlKey) return;
    decide({ event, deltaX: event.deltaX, deltaY: event.deltaY });
  }

  function onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch) return;
    touchX = touch.clientX;
    touchY = touch.clientY;
  }

  function onTouchMove(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch || event.touches.length > 1) return;
    // A finger moving up scrolls down, like a positive wheel delta
    const deltaX = touchX - touch.clientX;
    const deltaY = touchY - touch.clientY;
    touchX = touch.clientX;
    touchY = touch.clientY;
    decide({ event, deltaX, deltaY });
  }

  const options = { capture: true, passive: false };
  useEventListener(document, "wheel", onWheel, options);
  useEventListener(document, "touchstart", onTouchStart, { capture: true, passive: true });
  useEventListener(document, "touchmove", onTouchMove, options);
}
