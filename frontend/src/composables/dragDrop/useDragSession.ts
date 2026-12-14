import { computed, shallowRef, type Directive } from "vue";

/**
 * Dragging in the app (owner 05.12.2026, Variante B): our own pointer drag, not the browser's
 * HTML drag. Only so the mouse shows the closed hand everywhere and never the browser's "no
 * entry" sign; whether a drop fits says the ghost at the pointer (DragGhost.vue). Mouse and pen
 * only: on touch a long press opens the context menu, and phones add by buttons.
 *
 * Sources call `pressToDrag` on pointerdown; drop places carry `v-drop-zone` with a `DropZone`.
 * While dragging, the innermost zone under the pointer that answers wins.
 */

export const DRAG_KIND = {
  /** An entry of the list (automation, script, scene, helper). */
  entry: "entry",
  /** A plain entity (light, sensor …) of the "Entitäten" list. */
  entity: "entity",
  /** A folder of the tree, sorted among its siblings. */
  folder: "folder",
  /** A place of an own blueprint (0.17): `in:<key>` or `fx:<path>`, onto a group of its recipe. */
  place: "place",
  /**
   * A device of the fill list (0.17-Fund 2), by its device ID: only a tile that takes devices
   * takes it. Every other drop place refuses it by name, so a device ID never reaches HA as an
   * entity ID.
   */
  device: "device",
  /**
   * A blueprint of the list (0.17-Fund 4), by its key: only a folder of the navigation takes it
   * (fill in, landing there). Every other drop place refuses it by name.
   */
  blueprint: "blueprint",
  /**
   * A block of a flow (0.17.0, Fund 14), by its place ("actions.0.then.1"): only the flow it comes
   * from takes it. Every other drop place refuses it by name.
   */
  block: "block",
} as const;
export type DragKind = (typeof DRAG_KIND)[keyof typeof DRAG_KIND];

/**
 * Kinds that only one sort of place takes, with the text key of the grey refusal everywhere else:
 * a drop place that is not that sort answers with it and never acts on the ID.
 */
const ONLY_ELSEWHERE: Partial<Record<DragKind, string>> = {
  [DRAG_KIND.device]: "drag.why.deviceOnlyTile",
  [DRAG_KIND.blueprint]: "drag.why.blueprintOnlyFolder",
  [DRAG_KIND.block]: "drag.why.blockOnlyFlow",
};

/** The refusal's text key for a kind this place does not take by nature; null for the others. */
export function refusalKeyOf(kind: DragKind): string | null {
  return ONLY_ELSEWHERE[kind] ?? null;
}

/** What the ghost shows: the row's icon in its colours and its name. */
export type DragLook = {
  /** HA icon ("mdi:sofa"); without one, `fallback`, an MDI class. */
  icon: string | null;
  fallback: string;
  /** Class with the icon's colour pair as in the list ("kind-automation"); empty: grey. */
  tone: string;
  /** Own colour of the icon (a folder's colour). */
  color?: string;
  name: string;
};

export type Drag = {
  kind: DragKind;
  /** The grabbed row: entity ID or folder path. */
  id: string;
  /** All that moves along (the ticked rows), the grabbed one included. */
  ids: readonly string[];
  look: DragLook;
  /** The drag is over, dropped or not. */
  onEnd?: () => void;
};

/** What letting go does here, or in grey why it cannot. */
export type DropStatus = {
  text: string;
  isOk: boolean;
  /** Only the grabbed row goes here, never the ticked ones: the ghost leaves out "+N". */
  isSingle?: boolean;
};

export type DropPoint = {
  /** What really lies under the pointer. */
  element: Element;
  /** The element that carries the zone. */
  zone: Element;
  x: number;
  y: number;
};

/**
 * How a drop place looks from the moment a drag starts (owner 03.12. and 11.12.: every drop area
 * lights up at once, not only under the pointer): `ok` lights up, `no` steps back, `none` is not
 * concerned (another kind of drag). The directive writes it to `data-drop`.
 */
export const DROP_READY = { ok: "ok", no: "no", none: "none" } as const;
export type DropReady = (typeof DROP_READY)[keyof typeof DROP_READY];

/** Attribute every drop place carries; `data-drop` holds its `DropReady` while a drag runs. */
export const DROP_ZONE_ATTRIBUTE = "data-drop-zone";
export const DROP_READY_ATTRIBUTE = "data-drop";

export type DropZone = {
  /**
   * What this place says to the drag as soon as it starts, without a pointer. Every drop place
   * answers it, so all of them light up the same way (the click robot checks it).
   */
  ready: (drag: Drag) => DropReady;
  /** Null: no place for this drag; the zone around it may answer. */
  over: (drag: Drag, point: DropPoint) => DropStatus | null;
  /** The pointer left, or the drag ended. */
  leave?: () => void;
  /** Called only when `over` said it fits. */
  drop: (drag: Drag, point: DropPoint) => void;
};

/** What the ghost does on the page; DragGhost.vue fills it in. */
export type GhostHooks = {
  move: (x: number, y: number) => void;
  /** Flies back to the row; `done` once it is there. */
  flyBack: (box: DOMRect | null, done: () => void) => void;
};

/**
 * A press of the mouse or a pen only becomes a drag after this many pixels, so a click stays a
 * click even when the hand shakes (0.17.0, Demo-Fund 4, owner 13.12.: with 5 px a folder slipped
 * into another unnoticed). The one number for every drag of the app, the time line included.
 */
export const DRAG_START_PX = 10;
/** Near the edge of a scrolling list it scrolls along, up to this many pixels a frame. */
const EDGE_PX = 40;
const SCROLL_MAX_PX = 14;
/** Pressing these never drags the row: they have their own use. */
const NO_DRAG = 'input, textarea, select, [contenteditable="true"], [draggable="false"]';

const zones = new WeakMap<Element, DropZone>();
/** The mounted drop places, so a starting drag can mark all of them at once. */
const zoneElements = new Set<Element>();
const active = shallowRef<Drag | null>(null);
const status = shallowRef<DropStatus | null>(null);
const lifted = computed((): ReadonlySet<string> => new Set(active.value?.ids ?? []));

let ghost: GhostHooks | null = null;
let press: { x: number; y: number; source: HTMLElement; begin: () => Drag | null } | null = null;
let source: HTMLElement | null = null;
let current: { zone: DropZone; point: DropPoint } | null = null;
let pointer = { x: 0, y: 0 };
let frame = 0;

/** The innermost zone from `element` up that takes the drag. */
function zoneAt(drag: Drag, element: Element, x: number, y: number) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const zone = zones.get(node);
    if (!zone) continue;
    const point = { element, zone: node, x, y };
    const answer = zone.over(drag, point);
    if (answer) return { zone, point, answer };
  }
  return null;
}

/** The pointer is over `element`: asks the zones and tells the ghost. */
function overElement(element: Element | null, x = pointer.x, y = pointer.y): DropStatus | null {
  const drag = active.value;
  if (!drag) return null;
  pointer = { x, y };

  const hit = element ? zoneAt(drag, element, x, y) : null;
  if (current && current.zone !== hit?.zone) current.zone.leave?.();
  current = hit ? { zone: hit.zone, point: hit.point } : null;
  status.value = hit?.answer ?? null;
  ghost?.move(x, y);
  return status.value;
}

function elementAt(x: number, y: number): Element | null {
  // Not in jsdom; the ghost itself never answers (pointer-events: none)
  return document.elementFromPoint?.(x, y) ?? null;
}

/** The nearest list that can scroll further in the pointer's direction. */
function scrollStep(element: Element | null, y: number): { list: Element; by: number } | null {
  for (let node = element; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (!/(auto|scroll)/.test(overflowY) || node.scrollHeight <= node.clientHeight) continue;

    const box = node.getBoundingClientRect();
    const fromTop = y - box.top;
    const fromBottom = box.bottom - y;
    if (fromTop < EDGE_PX && node.scrollTop > 0) {
      return { list: node, by: -Math.ceil(((EDGE_PX - fromTop) / EDGE_PX) * SCROLL_MAX_PX) };
    }
    if (fromBottom < EDGE_PX && node.scrollTop + node.clientHeight < node.scrollHeight) {
      return { list: node, by: Math.ceil(((EDGE_PX - fromBottom) / EDGE_PX) * SCROLL_MAX_PX) };
    }
  }
  return null;
}

/** One frame: what lies under the pointer, and scrolling along at an edge. */
function tick(): void {
  frame = 0;
  if (!active.value) return;

  const element = elementAt(pointer.x, pointer.y);
  const step = scrollStep(element, pointer.y);
  if (step) {
    step.list.scrollTop += step.by;
    // Something else lies under the pointer now; keep going while it rests at the edge
    frame = requestAnimationFrame(tick);
  }
  overElement(step ? elementAt(pointer.x, pointer.y) : element);
}

function schedule(): void {
  if (!frame) frame = requestAnimationFrame(tick);
}

/** Writes what a place says to the running drag; without a drag the mark goes. */
function markZone(element: Element): void {
  const drag = active.value;
  const zone = zones.get(element);
  if (drag && zone) element.setAttribute(DROP_READY_ATTRIBUTE, zone.ready(drag));
  else element.removeAttribute(DROP_READY_ATTRIBUTE);
}

function markAllZones(): void {
  zoneElements.forEach(markZone);
}

/** Starts a drag without a press: for tests, and for the probes of the click robot. */
function begin(drag: Drag, from: HTMLElement | null = null): void {
  if (active.value) finish();
  active.value = drag;
  source = from;
  document.body.classList.add("is-dragging");
  markAllZones();
  window.getSelection()?.removeAllRanges();
}

/** The drag is over: everything as before. */
function finish(): void {
  const drag = active.value;
  current?.zone.leave?.();
  current = null;
  active.value = null;
  status.value = null;
  source = null;
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  document.body.classList.remove("is-dragging");
  markAllZones();
  drag?.onEnd?.();
}

/** Back to the row, nothing happens (dropped where it does not fit, or Escape). */
function cancel(): void {
  if (!active.value) return;
  const box = source?.isConnected ? source.getBoundingClientRect() : null;
  if (!ghost || reducedMotion()) {
    finish();
    return;
  }
  // Nothing under the pointer counts any more while it flies: no frame that scrolls along at an
  // edge or lights a drop place again (the pointer's listeners are off by now)
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  current?.zone.leave?.();
  current = null;
  status.value = null;
  const drag = active.value;
  ghost.flyBack(box, () => {
    if (active.value === drag) finish();
  });
}

/** Lets go where the pointer is now; true when something was dropped. */
function release(): boolean {
  const drag = active.value;
  if (!drag) return false;

  const hit = current;
  if (hit && status.value?.isOk) {
    try {
      hit.zone.drop(drag, hit.point);
    } finally {
      finish();
    }
    return true;
  }
  cancel();
  return false;
}

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/**
 * After a drag the button comes up over some row: that must not be a click on it, nor a click
 * "outside" for a menu the drop just opened (those listen on the window too, hence "immediate").
 */
function swallowClick(): void {
  const stop = (event: Event): void => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}

/** The primary button in `PointerEvent.buttons`. */
const PRIMARY_BUTTON = 1;

/**
 * The button came up where no `pointerup` reached the page (a browser menu took the pointer): ends
 * the press or the drag without a drop, so the next click never drops it somewhere.
 */
function endLost(): void {
  stopListening();
  if (active.value) finish();
}

function onMove(event: PointerEvent): void {
  if ((event.buttons & PRIMARY_BUTTON) === 0) {
    endLost();
    return;
  }
  if (press && !active.value) {
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_START_PX) return;
    const drag = press.begin();
    if (!drag) {
      stopListening();
      return;
    }
    begin(drag, press.source);
  }
  if (!active.value) return;
  pointer = { x: event.clientX, y: event.clientY };
  schedule();
}

function onUp(event: PointerEvent): void {
  stopListening();
  if (!active.value) return;
  // Exactly where the button came up, not where the last frame was
  overElement(elementAt(event.clientX, event.clientY), event.clientX, event.clientY);
  swallowClick();
  release();
}

function onKey(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  // A dialog behind must not close on this Escape
  event.preventDefault();
  event.stopPropagation();
  stopListening();
  cancel();
}

/** Lost the pointer (another window, the system took it): no drop, no flight. */
function onLost(event: Event): void {
  // Captured on the window, a blur also comes from any field losing focus: only the window's counts
  if (event.type === "blur" && event.target !== window) return;
  stopListening();
  if (active.value) finish();
}

/**
 * A new press while one is held: the browser sends no `pointerdown` for a second button, so the
 * first one came up unseen. Ends it without a drop; the new press goes on as usual.
 */
function onPressAgain(): void {
  endLost();
}

/** A right click while dragging: no browser menu (it would swallow the button-up), the drag ends. */
function onMenu(event: Event): void {
  if (!active.value) return;
  event.preventDefault();
  stopListening();
  cancel();
}

/** Pressing and moving over rows must not select their text. */
function noSelect(event: Event): void {
  event.preventDefault();
}

const LISTENERS = [
  ["pointermove", onMove],
  ["pointerup", onUp],
  ["pointerdown", onPressAgain],
  ["pointercancel", onLost],
  ["contextmenu", onMenu],
  ["keydown", onKey],
  ["blur", onLost],
  ["selectstart", noSelect],
] as const;

function startListening(): void {
  for (const [type, handler] of LISTENERS) {
    window.addEventListener(type, handler as EventListener, { capture: true });
  }
}

function stopListening(): void {
  press = null;
  for (const [type, handler] of LISTENERS) {
    window.removeEventListener(type, handler as EventListener, { capture: true });
  }
}

/**
 * Call on a row's pointerdown. A press that moves `DRAG_START_PX` becomes a drag; `begin` then
 * says what is dragged (null: nothing). A press that moves less stays a click.
 */
export function pressToDrag(event: PointerEvent, beginDrag: () => Drag | null): void {
  if (event.pointerType === "touch" || event.button !== 0 || press || active.value) return;
  if (event.target instanceof Element && event.target.closest(NO_DRAG)) return;

  press = {
    x: event.clientX,
    y: event.clientY,
    source: event.currentTarget as HTMLElement,
    begin: beginDrag,
  };
  startListening();
}

function setZone(element: Element, value: DropZone | null | undefined): void {
  if (value) {
    zones.set(element, value);
    zoneElements.add(element);
    element.setAttribute(DROP_ZONE_ATTRIBUTE, "");
  } else {
    zones.delete(element);
    zoneElements.delete(element);
    element.removeAttribute(DROP_ZONE_ATTRIBUTE);
  }
  // A place that appears or changes during a drag (a folder opened) lights up like the others
  markZone(element);
}

/** Marks an element as a drop place; `null` switches it off. */
export const vDropZone: Directive<Element, DropZone | null | undefined> = {
  mounted(element, { value }) {
    setZone(element, value);
  },
  updated(element, { value }) {
    setZone(element, value);
  },
  beforeUnmount(element) {
    setZone(element, null);
  },
};

export function useDragSession() {
  return {
    /** What is dragged right now; null while nothing is. */
    active,
    /** What letting go here would do; null over no drop place. */
    status,
    /** The IDs of the rows that move: they stay as pale placeholders. */
    lifted,
    /** Where the pointer is. */
    pointer: (): { x: number; y: number } => pointer,
    bindGhost: (hooks: GhostHooks | null): void => {
      ghost = hooks;
    },
    begin,
    overElement,
    release,
    cancel,
  };
}
