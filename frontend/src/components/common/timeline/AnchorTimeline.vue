<template>
  <div
    ref="root"
    class="timeline"
    :class="{ 'timeline--dragging': drop, 'timeline--refused': drop && !drop.isOk }"
  >
    <div class="timeline__axis" aria-hidden="true">
      <span />
      <div class="timeline__ticks">
        <span v-for="hour in TICKS" :key="hour" :style="{ left: `${(hour / 24) * 100}%` }">
          {{ hour }}
        </span>
      </div>
    </div>

    <div
      v-for="(row, index) in rows"
      :key="row.key"
      class="timeline__row"
      :class="{
        'timeline__row--current': row.isCurrent,
        'timeline__row--fit': drop?.rows.has(index),
        'timeline__row--under': drop?.under === index,
      }"
    >
      <span class="timeline__day" :title="row.title">{{ row.label }}</span>
      <div
        :ref="(element) => rememberTrack(index, element)"
        class="timeline__track"
        data-timeline-track
        @pointerdown="(event) => onPress(event, null)"
      >
        <button
          v-for="piece in piecesOf(index)"
          :key="`${piece.item.id}-${piece.from}`"
          type="button"
          class="timeline__item"
          :class="[
            piece.item.look ? `timeline__item--${piece.item.look}` : '',
            {
              'timeline__item--cut-left': !piece.isFirst,
              'timeline__item--cut-right': !piece.isLast,
              'timeline__item--refused': piece.item.isRefused,
            },
          ]"
          :style="{
            left: `${(piece.from / span) * 100}%`,
            width: `${((piece.to - piece.from) / span) * 100}%`,
            ...piece.item.tone,
          }"
          :title="piece.item.title"
          :aria-label="piece.item.title"
          :aria-pressed="piece.item.look === 'chosen'"
          :tabindex="piece.isFirst ? 0 : -1"
          :data-timeline-item="piece.item.id"
          @pointerdown.stop="(event) => onPress(event, piece.item.id)"
          @keydown="(event) => emit('key', { id: piece.item.id, event })"
          @focus="emit('focusItem', piece.item.id)"
        >
          <span
            v-if="piece.isFirst"
            class="timeline__anchor timeline__anchor--start"
            data-timeline-anchor="start"
            aria-hidden="true"
          />
          <span class="timeline__label">{{ piece.isFirst ? labelOf(piece) : "" }}</span>
          <span
            v-if="piece.isLast"
            class="timeline__anchor timeline__anchor--end"
            data-timeline-anchor="end"
            aria-hidden="true"
          />
        </button>
        <span
          v-if="now && now.row === index"
          class="timeline__now"
          :style="{ left: `${(now.at / span) * 100}%` }"
          :title="nowTitle"
          aria-hidden="true"
        />
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="sign && pointer"
        class="timeline-sign"
        :class="sign.isOk ? 'timeline-sign--ok' : 'timeline-sign--no'"
        :style="{ transform: `translate(${pointer.x + 16}px, ${pointer.y - 14}px)` }"
        :data-timeline-sign="sign.isOk ? 'ok' : 'no'"
        aria-hidden="true"
      >
        <span v-if="!sign.isOk" class="mdi mdi-cancel" />
        {{ sign.text }}
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import type {
  TimelineDropLook,
  TimelineItem,
  TimelinePiece,
  TimelinePoint,
  TimelineRow,
  TimelineSign,
} from "./timelineTypes";

/**
 * The time line with anchors (new pattern, 0.17.0; docs/ui/layout.md → Consistency): rows with the
 * time running across, items with an anchor at each end. It only draws and reports gestures: a
 * press on an item (with the anchor grabbed) or a free spot, the pointer moving, letting go,
 * cancelling (Escape, a right click, the button lost), keys on an item. What they do decides the
 * caller, who also says which rows light up and what the sign at the pointer says, like every drop
 * area of the app.
 */

const TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
/** A press becomes a drag after this many pixels, so a click stays a click. */
const START_PX = 4;
/** The anchors sit half outside the item; the label keeps this much room at each side. */
const LABEL_PADDING_PX = 20;
/** The font of the label (bold 11.5 px in the body font, see the style below). */
const LABEL_FONT = "600 11.5px";
/** Rows count as hit a little above and below. */
const ROW_SLOP_PX = 2;
/** Past the right end of a row by this much means "until the end of the day". */
const PAST_END_PX = 4;

const props = defineProps<{
  rows: TimelineRow[];
  items: TimelineItem[];
  /** Seconds one row stands for (a day). */
  span: number;
  /** The red line "now" with triangles (owner 10.12.: red), or none. */
  now: { row: number; at: number } | null;
  nowTitle: string;
  /** Rows to light while dragging; null when nothing is dragged. */
  drop: TimelineDropLook | null;
  sign: TimelineSign | null;
}>();

const emit = defineEmits<{
  press: [{ id: string | null; edge?: "start" | "end"; point: TimelinePoint; isTouch: boolean }];
  move: [TimelinePoint];
  release: [{ isMoved: boolean }];
  cancel: [];
  key: [{ id: string; event: KeyboardEvent }];
  focusItem: [string];
}>();

const root = ref<HTMLElement | null>(null);
const tracks: HTMLElement[] = [];
const trackWidth = ref(0);
const pointer = ref<{ x: number; y: number } | null>(null);
let pressAt: { x: number; y: number } | null = null;
let isMoved = false;
let resizer: ResizeObserver | null = null;

function rememberTrack(index: number, element: unknown): void {
  if (element instanceof HTMLElement) tracks[index] = element;
}

type ShownPiece = TimelinePiece & { item: TimelineItem };

const piecesByRow = computed(() => {
  const byRow = new Map<number, ShownPiece[]>();
  for (const item of props.items) {
    for (const piece of item.pieces) {
      const list = byRow.get(piece.row) ?? [];
      list.push({ ...piece, item });
      byRow.set(piece.row, list);
    }
  }
  return byRow;
});

function piecesOf(row: number): ShownPiece[] {
  return piecesByRow.value.get(row) ?? [];
}

// --- The label by width (dummy v80): the longest text that fits, else a shorter one, else none --

let measure: CanvasRenderingContext2D | null = null;
let fontFamily = "";

function textWidth(text: string): number {
  if (!measure) {
    measure = document.createElement("canvas").getContext("2d");
    fontFamily = root.value ? getComputedStyle(root.value).fontFamily : "sans-serif";
  }
  if (!measure) return text.length * 7;
  measure.font = `${LABEL_FONT} ${fontFamily}`;
  return measure.measureText(text).width;
}

function labelOf(piece: ShownPiece): string {
  const room = ((piece.to - piece.from) / props.span) * trackWidth.value - LABEL_PADDING_PX;
  if (trackWidth.value === 0) return piece.item.labels[0] ?? "";
  return piece.item.labels.find((label) => textWidth(label) <= room) ?? "";
}

// --- Pointer --------------------------------------------------------------------------------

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
  return { row, at: fraction * props.span, isPastEnd: x > box.right + PAST_END_PX };
}

function onPress(event: PointerEvent, id: string | null): void {
  if (event.button !== 0) return;
  const point = pointAt(event.clientX, event.clientY);
  if (!point) return;
  const isTouch = event.pointerType === "touch";
  // A finger on a free spot keeps scrolling the page; a tap there still adds an hour
  if (id || !isTouch) event.preventDefault();
  const anchor = (event.target as Element).closest("[data-timeline-anchor]");
  const edge = anchor?.getAttribute("data-timeline-anchor") as "start" | "end" | undefined;

  pressAt = { x: event.clientX, y: event.clientY };
  isMoved = false;
  emit("press", { id, ...(edge ? { edge } : {}), point, isTouch });
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("contextmenu", onContextMenu, true);
  if (id) focusItem(id);
}

function onMove(event: PointerEvent): void {
  if (!pressAt) return;
  // The button came up where the page did not see it
  if ((event.buttons & 1) === 0) {
    onCancel();
    return;
  }
  if (!isMoved && Math.hypot(event.clientX - pressAt.x, event.clientY - pressAt.y) < START_PX) {
    return;
  }
  isMoved = true;
  pointer.value = { x: event.clientX, y: event.clientY };
  const point = pointAt(event.clientX, event.clientY);
  if (point) emit("move", point);
}

function onUp(): void {
  const wasMoved = isMoved;
  stop();
  emit("release", { isMoved: wasMoved });
}

function onCancel(): void {
  stop();
  emit("cancel");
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

function focusItem(id: string): void {
  const element = root.value?.querySelector<HTMLElement>(
    `[data-timeline-item="${CSS.escape(id)}"][tabindex="0"]`,
  );
  element?.focus({ preventScroll: true });
}

onMounted(() => {
  const first = tracks[0];
  if (!first) return;
  trackWidth.value = first.getBoundingClientRect().width;
  resizer = new ResizeObserver(() => {
    trackWidth.value = first.getBoundingClientRect().width;
  });
  resizer.observe(first);
});

onBeforeUnmount(() => {
  stop();
  resizer?.disconnect();
});

defineExpose({ focusItem });
</script>

<style scoped>
.timeline {
  display: grid;
  gap: 4px;
  align-content: start;
  min-width: 0;
  padding: 10px 12px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  user-select: none;
  -webkit-user-select: none;
}

.timeline__axis,
.timeline__row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 6px;
  align-items: center;
}

.timeline__ticks {
  position: relative;
  height: 16px;
  color: var(--faint);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.timeline__ticks span {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
}

.timeline__ticks span:first-child {
  transform: none;
}

.timeline__ticks span:last-child {
  transform: translateX(-100%);
}

.timeline__day {
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
}

.timeline__row--current .timeline__day {
  color: var(--accent);
}

.timeline__track {
  position: relative;
  height: var(--timeline-row-height, 40px);
  border-radius: 7px;
  outline: 2px solid transparent;
  outline-offset: 1px;
  background-color: var(--surface-2);
  background-image:
    linear-gradient(to right, var(--line-strong) 1px, transparent 1px),
    linear-gradient(to right, var(--line) 1px, transparent 1px);
  background-size:
    25% 100%,
    calc(100% / 24) 100%;
  cursor: crosshair;
  touch-action: pan-y;
  transition: opacity 0.12s;
}

/* Dragging lights the rows like every drop area: fitting ones dashed, the one under the pointer
   solid, the others step back; grey when it cannot be let go */
.timeline--dragging .timeline__track {
  opacity: 0.45;
}

.timeline--dragging .timeline__row--fit .timeline__track {
  opacity: 1;
  outline: 1.5px dashed var(--accent);
}

.timeline--dragging .timeline__row--under .timeline__track {
  opacity: 1;
  outline: 2px solid var(--accent);
}

.timeline--refused .timeline__row--fit .timeline__track,
.timeline--refused .timeline__row--under .timeline__track {
  outline-color: var(--faint);
}

.timeline__item {
  position: absolute;
  top: 3px;
  bottom: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 8px;
  padding: 0 10px;
  border: 1px solid var(--tone);
  border-radius: 6px;
  background: var(--tone-soft);
  color: var(--fg);
  font: 600 11.5px/1 var(--font-body);
  white-space: nowrap;
  cursor: grab;
  touch-action: none;
}

.timeline--dragging .timeline__item {
  cursor: grabbing;
}

.timeline__item--cut-left {
  border-left: 2px dotted var(--tone);
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
}

.timeline__item--cut-right {
  border-right: 2px dotted var(--tone);
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

/* The chosen item: full accent, its text in --on-accent (owner 10.12., dummy v81) */
.timeline__item--chosen {
  z-index: 2;
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
  color: var(--on-accent);
}

.timeline__item--chosen.timeline__item--cut-left {
  border-left: 2px dotted var(--on-accent);
}

.timeline__item--chosen.timeline__item--cut-right {
  border-right: 2px dotted var(--on-accent);
}

/* The others that change along: accent frame and tint, no anchors */
.timeline__item--group {
  border-color: var(--accent);
  background: var(--accent-soft);
}

/* Only a hint (same time elsewhere, "Nur …"): dashed accent frame, its own colour stays */
.timeline__item--twin {
  border: 1.5px dashed var(--accent);
}

.timeline__item--group.timeline__item--cut-left,
.timeline__item--twin.timeline__item--cut-left {
  border-left: 2px dotted var(--accent);
}

.timeline__item--group.timeline__item--cut-right,
.timeline__item--twin.timeline__item--cut-right {
  border-right: 2px dotted var(--accent);
}

.timeline__item--refused {
  opacity: 0.5;
}

.timeline__item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.timeline__label {
  min-width: 0;
  overflow: hidden;
  text-align: center;
  pointer-events: none;
}

/* The anchors: small grips on the edge, half outside; shown on hover, focus and when chosen */
.timeline__anchor {
  position: absolute;
  top: 50%;
  z-index: 3;
  width: 8px;
  height: 22px;
  margin-top: -11px;
  border: 2px solid var(--accent);
  border-radius: 4px;
  background: var(--surface);
  cursor: ew-resize;
  opacity: 0;
  touch-action: none;
}

.timeline__anchor--start {
  left: -5px;
}

.timeline__anchor--end {
  right: -5px;
}

.timeline__item:hover .timeline__anchor,
.timeline__item:focus-visible .timeline__anchor,
.timeline__item--chosen .timeline__anchor {
  opacity: 1;
}

.timeline__item--group .timeline__anchor,
.timeline__item--twin .timeline__anchor {
  display: none;
}

/* Now: red with a small triangle at each end (owner 10.12.) */
.timeline__now {
  position: absolute;
  top: -3px;
  bottom: -3px;
  z-index: 3;
  width: 2px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--err);
  pointer-events: none;
}

.timeline__now::before,
.timeline__now::after {
  position: absolute;
  left: 50%;
  border-right: 5px solid transparent;
  border-left: 5px solid transparent;
  content: "";
  transform: translateX(-50%);
}

.timeline__now::before {
  top: -1px;
  border-top: 6px solid var(--err);
}

.timeline__now::after {
  bottom: -1px;
  border-bottom: 6px solid var(--err);
}

@container (max-width: 420px) {
  .timeline__item {
    padding: 0 4px;
  }
}

/* The sign at the pointer: the look of the drag ghost's "what" part (DragGhost.vue) */
.timeline-sign {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1000;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: min(420px, calc(100vw - 16px));
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  box-shadow: var(--shadow);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
}

.timeline-sign--ok {
  border-color: var(--ok);
  background: var(--ok-soft);
  color: var(--ok);
}

.timeline-sign--no {
  color: var(--faint);
  font-weight: 500;
}
</style>
