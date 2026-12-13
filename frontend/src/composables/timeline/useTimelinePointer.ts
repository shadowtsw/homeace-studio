import { onScopeDispose, ref } from "vue";

import type { TimelinePoint } from "@/components/common/timeline/timelineTypes";
import { DRAG_START_PX } from "@/composables/dragDrop/useDragSession";

/**
 * A finger becomes a drag after this many pixels; mouse and pen wait for the app's one number
 * (`DRAG_START_PX`), so a shaky click on the line never moves or draws a time.
 */
const TOUCH_START_PX = 4;
/** Rows count as hit a little above and below. */
const ROW_SLOP_PX = 2;
/** Past the right end of a row by this much means "until the end of the day". */
const PAST_END_PX = 4;

export type TimelinePress = {
  id: string | null;
  edge?: "start" | "end";
  point: TimelinePoint;
  isTouch: boolean;
};

type UseTimelinePointerOptions = {
  /** The row tracks, top to bottom, as the template rendered them. */
  tracks: HTMLElement[];
  /** Seconds one row stands for (a day). */
  span: () => number;
  onPress: (press: TimelinePress) => void;
  onMove: (point: TimelinePoint) => void;
  onRelease: (release: { isMoved: boolean }) => void;
  onCancel: () => void;
  /** Puts the focus on the pressed item. */
  focusItem: (id: string) => void;
};

/**
 * The gestures of `AnchorTimeline`: a press on an item (with the anchor grabbed) or a free spot, the
 * pointer moving, letting go, cancelling (Escape, a right click, the button lost). Only reports them
 * as rows and seconds; what they do decides the caller.
 */
export function useTimelinePointer(options: UseTimelinePointerOptions) {
  const { tracks, span } = options;
  /** Where the pointer is while dragging, for the sign; null otherwise. */
  const pointer = ref<{ x: number; y: number } | null>(null);
  let pressAt: { x: number; y: number } | null = null;
  let startPx = DRAG_START_PX;
  let isMoved = false;

  /** Row and second under the pointer; above the first row counts as the first, below as the last. */
  function pointAt(x: number, y: number): TimelinePoint | null {
    const boxes = tracks.map((track) => track.getBoundingClientRect());
    const first = boxes[0];
    const last = boxes[boxes.length - 1];
    if (!first || !last) return null;
    let row = boxes.findIndex((box) => y >= box.top - ROW_SLOP_PX && y <= box.bottom + ROW_SLOP_PX);
    if (row < 0) {
      if (y < first.top) row = 0;
      else if (y > last.bottom) row = boxes.length - 1;
      else
        row = Math.max(
          0,
          boxes.findIndex((box) => box.top > y),
        );
    }
    const box = boxes[row] ?? first;
    const fraction = Math.min(1, Math.max(0, (x - box.left) / box.width));
    return { row, at: fraction * span(), isPastEnd: x > box.right + PAST_END_PX };
  }

  function press(event: PointerEvent, id: string | null): void {
    if (event.button !== 0) return;
    const point = pointAt(event.clientX, event.clientY);
    if (!point) return;
    const isTouch = event.pointerType === "touch";
    // A finger on a free spot keeps scrolling the page; a tap there still adds an hour
    if (id || !isTouch) event.preventDefault();
    const anchor = (event.target as Element).closest("[data-timeline-anchor]");
    const edge = anchor?.getAttribute("data-timeline-anchor") as "start" | "end" | undefined;

    pressAt = { x: event.clientX, y: event.clientY };
    startPx = isTouch ? TOUCH_START_PX : DRAG_START_PX;
    isMoved = false;
    options.onPress({ id, ...(edge ? { edge } : {}), point, isTouch });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    if (id) options.focusItem(id);
  }

  function onMove(event: PointerEvent): void {
    if (!pressAt) return;
    // The button came up where the page did not see it
    if ((event.buttons & 1) === 0) {
      onCancel();
      return;
    }
    if (!isMoved && Math.hypot(event.clientX - pressAt.x, event.clientY - pressAt.y) < startPx) {
      return;
    }
    isMoved = true;
    pointer.value = { x: event.clientX, y: event.clientY };
    const point = pointAt(event.clientX, event.clientY);
    if (point) options.onMove(point);
  }

  function onUp(): void {
    const wasMoved = isMoved;
    stop();
    options.onRelease({ isMoved: wasMoved });
  }

  function onCancel(): void {
    stop();
    options.onCancel();
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    // Only the drag ends, never the dialog around it
    event.stopPropagation();
    event.preventDefault();
    onCancel();
  }

  function onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    onCancel();
  }

  function stop(): void {
    pressAt = null;
    pointer.value = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("contextmenu", onContextMenu, true);
  }

  onScopeDispose(stop);

  return { pointer, press };
}
