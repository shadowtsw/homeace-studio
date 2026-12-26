/**
 * The markers a recipe's flow carries through the app's flow view (`markedFlow`): an ingredient's
 * place as a text the view can show, taken back afterwards (`recipeDisplayFlow`, `unmarkedFlow`).
 */

/** Stands for an input while the flow view builds its chips; never shown, never saved. */
export const MARK = "homeace_input.";
export const MARK_FIND = /homeace_input\.([A-Za-z0-9_-]+)/;
/** A marker standing for an input, the whole text. */
export const MARK_WHOLE = /^homeace_input\.([A-Za-z0-9_-]+)$/;
/** Every marker in a text (a block's sentence: "Wenn homeace_input.lamp ausgeschaltet ist"). */
export const MARK_ALL = /homeace_input\.([A-Za-z0-9_-]+)/g;

/** Whether a value is one ingredient's place, e.g. a part of a duration (Fund 91). */
export const isMark = (value: unknown): boolean =>
  typeof value === "string" && MARK_WHOLE.test(value);
