/**
 * Where a key belongs to the typing or to a control, not to the page (Fund 108). The page's own
 * keys (↑/↓ through the list, F2 to rename, the menu key) stay out of these places.
 */

/**
 * Typing: fields, and editors that type into an editable element (the code editor, CodeMirror). Its
 * `contenteditable="false"` parts do not count.
 */
const TYPING_PLACES = [
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
].join(", ");

/** Controls whose ARIA role brings its own arrow keys (a menu, a list to pick from, a slider …). */
const OWN_ARROW_PLACES = [
  "combobox",
  "listbox",
  "menu",
  "menubar",
  "slider",
  "grid",
  "tree",
  "radiogroup",
  "spinbutton",
]
  .map((role) => `[role="${role}"]`)
  .join(", ");

/** True when the element is a field or an editor the user types into. */
export function isTypingPlace(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  // isContentEditable knows the inherited state; the selector covers the browsers (and test DOMs)
  // without it
  return (
    (target instanceof HTMLElement && target.isContentEditable) ||
    target.closest(TYPING_PLACES) !== null
  );
}

/**
 * True when an arrow key already belongs to someone: a handler used it (`preventDefault`), the user
 * types, or a control walks with it itself.
 */
export function isArrowKeyTaken(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) return true;
  const { target } = event;

  return (
    isTypingPlace(target) ||
    (target instanceof Element && target.closest(OWN_ARROW_PLACES) !== null)
  );
}
