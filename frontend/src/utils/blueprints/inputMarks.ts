/**
 * The markers a recipe's flow carries through the app's flow view (`markedFlow`): an ingredient's
 * place as a text the view can show, taken back afterwards (`recipeDisplayFlow`, `unmarkedFlow`).
 */

/** Stands for an input while the flow view builds its chips; never shown, never saved. */
export const MARK = "homeace_input.";
/**
 * How an ingredient stood in a target, where it is not the usual way (`targetMark`): as all of it
 * ("homeace_input_whole.lamp") or as its entity ("homeace_input_entity.lamp").
 */
export const MARK_TARGET_FORMS = { whole: "whole", entity: "entity" } as const;
export type MarkTargetForm = (typeof MARK_TARGET_FORMS)[keyof typeof MARK_TARGET_FORMS];

export const MARK_FIND = /homeace_input(?:_whole|_entity)?\.([A-Za-z0-9_-]+)/;
/** A marker standing for an input, the whole text. */
export const MARK_WHOLE = new RegExp(`^${MARK_FIND.source}$`);
/** Every marker in a text (a block's sentence: "Wenn homeace_input.lamp ausgeschaltet ist"). */
export const MARK_ALL = new RegExp(MARK_FIND.source, "g");

/** Whether a value is one ingredient's place, e.g. a part of a duration (Fund 91). */
export const isMark = (value: unknown): boolean =>
  typeof value === "string" && MARK_WHOLE.test(value);
