// Copied from core/labels/limits.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * The most labels HomeAce Studio gives one entry or entity. HA's own dialog has no limit; a list
 * this long is no overview anymore. The backend refuses more, the label picker says it before the
 * click ("Höchstens 50 Labels pro Eintrag.").
 */
export const LABELS_MAX = 50;

/**
 * Whether a label list may be written to something that already exists: at most
 * {@link LABELS_MAX} labels, or not more than it has now. An entry that got more in HA can still
 * lose labels here, it only never grows past the limit (owner 27.12.2026, "a"). Something new
 * (`current` 0) gets at most {@link LABELS_MAX}.
 *
 * @param next - How many different labels it would have.
 * @param current - How many it has in HA now, read from HA, never from the request.
 * @example labelsFit({ next: 59, current: 60 }) // true: one taken away
 * @example labelsFit({ next: 61, current: 60 }) // false
 * @example labelsFit({ next: 51, current: 50 }) // false
 */
export function labelsFit({ next, current }: { next: number; current: number }): boolean {
  return next <= LABELS_MAX || next <= current;
}

/** Whether one more label can be added to something with `count` labels. */
export function canAddLabel(count: number): boolean {
  return labelsFit({ next: count + 1, current: count });
}
