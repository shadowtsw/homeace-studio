type ClickKeys = Pick<MouseEvent, "shiftKey" | "ctrlKey" | "metaKey">;

/**
 * A click (or Enter) on a list row with Strg, ⌘ or Shift held ticks it like its checkbox, with
 * Shift as a range, and does not open it. On a Mac, Ctrl+click never arrives as a click: it is the
 * right-click there.
 */
export const isTickClick = ({ shiftKey, ctrlKey, metaKey }: ClickKeys): boolean =>
  shiftKey || ctrlKey || metaKey;

/**
 * Call on a row's mousedown: Shift+click must not mark the text from the last click to here. The
 * focus still moves to what was pressed, as with any click, so an open field elsewhere is left.
 * Fields and the checkbox keep the browser's own behaviour.
 */
export function keepTextUnmarked(event: MouseEvent): void {
  const { target } = event;
  if (!event.shiftKey || event.button !== 0 || !(target instanceof Element)) return;
  if (target.closest("input, textarea")) return;

  event.preventDefault();
  target.closest<HTMLElement>("button, [tabindex]")?.focus({ preventScroll: true });
}
