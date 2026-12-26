/** HA has no stated limit; this keeps names readable as chips. */
export const LABEL_NAME_MAX_LENGTH = 100;

/** An mdi icon like "mdi:lightbulb". */
export const LABEL_ICON_PATTERN = /^mdi:[a-z0-9-]+$/;

/** HA keeps either one of its colour names ("indigo", "light-blue") or a hex value. */
export const LABEL_COLOR_PATTERN = /^([a-z]+(-[a-z]+)*|#[0-9a-fA-F]{6})$/;

/**
 * Labels one entry or entity has at most after a change from HomeAce, shared with the label picker
 * (core/labels/limits.ts): one with more from HA may lose labels, never grow. A new flow's list
 * carries at most this many (MaxLabels).
 */
export { LABELS_MAX } from "../core/labels/limits";

/**
 * Label IDs one list of a request carries at most when it changes something that exists
 * (`MaxLabels({ forExisting: true })`). Only the size of the request: whether the labels fit is
 * checked against HA's list in the service (`requireLabelsFit`), since an entry may hold more than
 * LABELS_MAX from HA.
 */
export const LABEL_LIST_REQUEST_MAX = 1_000;
