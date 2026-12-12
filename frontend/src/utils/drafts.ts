import { plainCopy } from "@/utils/plainCopy";

/**
 * Unsaved edits of one entry. `base` is what HA had when the edits started; when HA's version
 * differs from it later, someone changed the entry meanwhile.
 */
export type Draft<T> = { base: T; value: T };

/** An entry's edits next to what HA has saved right now. */
export type KeepOptions<T> = { entityId: string; saved: T; value: T };

/** The same data, compared as JSON. */
export const isSameData = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) === JSON.stringify(second);

/**
 * The drafts without this entry's draft. Returns a new object, so a store that assigns it notices.
 *
 * @example dropFrom({ "a.x": draft }, "a.x") // {}
 */
export function dropFrom<D>(drafts: Record<string, D>, entityId: string): Record<string, D> {
  const rest = { ...drafts };
  delete rest[entityId];

  return rest;
}

/**
 * The drafts with this entry's edits kept. Edited back to what HA has, nothing is kept. The first
 * `base` stays while the user keeps editing, so a change in HA meanwhile still shows.
 *
 * @example keepIn({}, { entityId: "a.x", saved: 1, value: 2 }) // { "a.x": { base: 1, value: 2 } }
 * @example keepIn({ "a.x": draft }, { entityId: "a.x", saved: 1, value: 1 }) // {}
 */
export function keepIn<T>(
  drafts: Record<string, Draft<T>>,
  { entityId, saved, value }: KeepOptions<T>,
): Record<string, Draft<T>> {
  const rest = dropFrom(drafts, entityId);
  if (isSameData(value, saved)) return rest;

  const base = drafts[entityId]?.base ?? plainCopy(saved);

  return { ...rest, [entityId]: { base, value: plainCopy(value) } };
}
