/**
 * Rules of the one context menu (0.16) that need no Vue: where an element says what it is, and where
 * the browser's own menu stays (fields, selected text).
 */

/** On a row or node: `data-ctx="entity:light.kitchen"`; kinds see `ContextKind`. */
export const CTX_ATTR = "data-ctx";
/** On a "⋮" button: the same key; a click opens the menu at the button. */
export const CTX_BUTTON_ATTR = "data-ctx-button";

export const CONTEXT_KIND = {
  entry: "entry",
  entity: "entity",
  folder: "folder",
  area: "area",
  /** A place of an own blueprint (0.17): `in:<key>` or `fx:<path>`. */
  place: "place",
  /** A row of the blueprint list (R36-12): `<domain>:<path>` (`blueprintKey`). */
  blueprint: "blueprint",
} as const;
export type ContextKind = (typeof CONTEXT_KIND)[keyof typeof CONTEXT_KIND];

/** Long press on touch: time and how far the finger may move before it counts as scrolling. */
export const LONG_PRESS = { ms: 550, slop: 10 } as const;

export const contextKey = ({ kind, id }: { kind: ContextKind; id: string }): string =>
  `${kind}:${id}`;

/** "folder:Haus/Pool" → kind and id; null for anything else. Ids may contain ":" themselves. */
export function parseContextKey(key: string): { kind: ContextKind; id: string } | null {
  const at = key.indexOf(":");
  if (at < 1) return null;
  const kind = key.slice(0, at);
  const kinds: string[] = Object.values(CONTEXT_KIND);
  return kinds.includes(kind) ? { kind: kind as ContextKind, id: key.slice(at + 1) } : null;
}

/** Fields keep the browser's menu (copy, paste, spelling); so does the menu itself. */
const BROWSER_MENU_PLACES = 'input, textarea, select, [contenteditable="true"], .quick-menu';

/**
 * True where a right click shows the browser's own menu: in fields and on selected text, so copying
 * still works. A collapsed or empty selection does not count.
 */
export function keepsBrowserMenu({
  target,
  selectedText,
}: {
  target: Element;
  selectedText: string;
}): boolean {
  return target.closest(BROWSER_MENU_PLACES) !== null || selectedText.trim() !== "";
}

/** The menu key, or Shift+F10 (keyboards without one). */
export const isMenuKey = (event: Pick<KeyboardEvent, "key" | "shiftKey">): boolean =>
  event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
