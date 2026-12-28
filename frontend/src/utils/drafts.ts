import type { Ref } from "vue";

import { countEntityId, replaceEntityId } from "@/core/entityIdRefs";
import { holdId } from "@/utils/heldIds";
import { plainCopy } from "@/utils/plainCopy";

/**
 * Unsaved edits of one entry. `base` is what HA had when the edits started; when HA's version
 * differs from it later, someone changed the entry meanwhile. `isSending`: on its way to HA (see
 * {@link sendDraft}).
 */
export type Draft<T> = { base: T; value: T; isSending?: boolean };

/** An entry's edits next to what HA has saved right now. */
export type KeepOptions<T> = { entityId: string; saved: T; value: T };

/** A draft on its way to HA; exactly one of the two is called with the answer. */
export type SentDraft<T> = {
  /**
   * HA has saved it, `saved` is what HA has now.
   *
   * @returns Whether the user edited on since sending: those edits stay, with `saved` as `base`.
   */
  saved: (saved: T) => boolean;
  /** HA did not save it: the edits stay as they are now. */
  failed: () => void;
  /** The entry's entity ID, also after a rename meanwhile; null when it is gone (`holdId`). */
  entityId: () => string | null;
};

type SendOptions<D extends Draft<unknown>> = {
  drafts: Ref<Record<string, D>>;
  entityId: string;
  /** Compares two values; as JSON when left out. */
  isSame?: (first: D["value"], second: D["value"]) => boolean;
};

/** The same data, compared as JSON. */
export const isSameData = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) === JSON.stringify(second);

/**
 * The same config whatever the order of its keys, like the server's save guard (`sameConfig`): HA
 * writes the head of a flow in its own order. A key set to `undefined` counts as missing; the order
 * of a list counts.
 *
 * @example isSameConfig({ alias: "A", mode: "single" }, { mode: "single", alias: "A" }) // true
 */
export const isSameConfig = (first: unknown, second: unknown): boolean =>
  isSameData(withSortedKeys(first), withSortedKeys(second));

/** The value with the keys of every object in order; one set to `undefined` is left out. */
export function withSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withSortedKeys);
  if (value === null || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([first], [second]) => (first < second ? -1 : Number(first > second)))
      .map(([key, item]) => [key, withSortedKeys(item)]),
  );
}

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

/** An entry's old and new entity ID ("Entity-ID ändern"). */
export type EntityIdMove = { from: string; to: string };

/**
 * The drafts of renamed entries under their new entity IDs (Fund 106), all at once: one may get the
 * ID another one had until now (Fund 132). Returns the same object when none of them has a draft, so
 * a store that assigns it notices nothing.
 *
 * @example moveIn({ "a.x": 1, "a.y": 2 }, [{ from: "a.x", to: "a.y" }, { from: "a.y", to: "a.x" }])
 *   // { "a.x": 2, "a.y": 1 }
 */
export function moveIn<D>(
  drafts: Record<string, D>,
  moves: readonly EntityIdMove[],
): Record<string, D> {
  const moved = moves.flatMap(({ from, to }) => {
    const draft = drafts[from];
    return draft === undefined || from === to ? [] : [{ from, to, draft }];
  });
  if (moved.length === 0) return drafts;

  const rest = moved.reduce((left, { from }) => dropFrom(left, from), drafts);
  return { ...rest, ...Object.fromEntries(moved.map(({ to, draft }) => [to, draft])) };
}

/** {@link moveIn} for a map a store keeps beside its drafts; changes the map. */
export function moveKeys<D>(kept: Map<string, D>, moves: readonly EntityIdMove[]): void {
  const next = moveIn(Object.fromEntries(kept), moves);
  kept.clear();
  for (const [entityId, value] of Object.entries(next)) kept.set(entityId, value);
}

/**
 * The drafts with a copy of this entry's draft under the copy's entity ID ("Duplizieren" with its
 * edits, owner 22.12.): the original keeps its own. The copy is not on its way to HA, whatever the
 * original is. `adjust` fits it to the copy (e.g. its own id and name). Returns the same object when
 * the entry has none.
 *
 * @example copyIn({ "a.x": draft }, { from: "a.x", to: "a.y" }) // { "a.x": draft, "a.y": draft }
 */
export function copyIn<D extends Draft<unknown>>(
  drafts: Record<string, D>,
  { from, to }: EntityIdMove,
  adjust: (draft: D) => D = (draft) => draft,
): Record<string, D> {
  const draft = drafts[from];
  if (draft === undefined || from === to) return drafts;

  const copy = plainCopy(adjust(draft));
  delete copy.isSending;

  return { ...drafts, [to]: copy };
}

/**
 * The drafts with an entity ID replaced in what other entries' edits name ("Entity-ID ändern" with
 * "Verweise", Frage 3): the same rule the backend runs on what HA has saved (`replaceEntityId` in
 * core), in `base` too, since HA has the new ID now. The entry's own draft is among them, like its
 * own config in the backend (Session 149, Punkt 9: a flow that names itself); `move` then takes it
 * along to the new ID. Returns the same object when no draft names the ID.
 *
 * @example renameIdIn({ "script.a": draft }, { from: "light.x", to: "light.y" })
 */
export function renameIdIn<D extends Draft<unknown>>(
  drafts: Record<string, D>,
  { from, to }: EntityIdMove,
): Record<string, D> {
  let renamed = drafts;
  for (const [entityId, draft] of Object.entries(drafts)) {
    const next = replaceEntityId({ value: draft, from, to }) as D;
    if (!isSameData(next, draft)) renamed = { ...renamed, [entityId]: next };
  }
  return renamed;
}

/**
 * How often an entity ID stands in unsaved edits, per entry with any, the entry's own among them
 * (for the "Entity-ID ändern" dialog, which names them before the click).
 */
export function idCountsIn(
  drafts: Record<string, Draft<unknown>>,
  entityId: string,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(drafts)
      .map(([id, draft]) => [id, countEntityId({ value: draft.value, entityId })] as const)
      .filter(([, count]) => count > 0),
  );
}

/**
 * The drafts with this entry's edits kept. Edited back to what HA has, nothing is kept, except
 * while the draft is being saved: then HA is about to have something else. The first `base` stays
 * while the user keeps editing, so a change in HA meanwhile still shows.
 *
 * @example keepIn({}, { entityId: "a.x", saved: 1, value: 2 }) // { "a.x": { base: 1, value: 2 } }
 * @example keepIn({ "a.x": draft }, { entityId: "a.x", saved: 1, value: 1 }) // {}
 */
export function keepIn<T>(
  drafts: Record<string, Draft<T>>,
  { entityId, saved, value }: KeepOptions<T>,
): Record<string, Draft<T>> {
  const kept = drafts[entityId];
  if (!kept?.isSending && isSameData(value, saved)) return dropFrom(drafts, entityId);

  const base = kept?.base ?? plainCopy(saved);

  return { ...drafts, [entityId]: { ...kept, base, value: plainCopy(value) } };
}

/**
 * Marks an entry's draft as being saved and says what becomes of it once HA answers. What the user
 * edits until then is not part of the save and must not go with it (0.17.1, review finding 2). The
 * answer finds the draft under a new entity ID, too, and never touches another entry's.
 *
 * @example
 * const sending = sendDraft({ drafts: helpers, entityId });
 * const view = await saveHelper(...); // sending.failed() when it throws
 * const isEditedOn = sending.saved(view.settings);
 */
export function sendDraft<D extends Draft<unknown>>({
  drafts,
  entityId,
  isSame = isSameData,
}: SendOptions<D>): SentDraft<D["base"]> {
  const sent = drafts.value[entityId];
  if (sent) drafts.value = { ...drafts.value, [entityId]: { ...sent, isSending: true } };
  const own = holdId(entityId);

  /**
   * Goes on from `base` (left out: the draft's own); without a difference to it or to what was sent
   * nothing is left to save.
   */
  function settle(answer?: { base: D["base"]; sent?: D["value"] }): boolean {
    own.release();
    const id = own.now();
    const kept = id === null ? undefined : drafts.value[id];
    if (id === null || !kept) return false;

    const base = answer ? answer.base : kept.base;
    const done = answer && sent ? [sent.value, base] : [base];
    if (done.some((value) => isSame(kept.value, value))) {
      drafts.value = dropFrom(drafts.value, id);
      return false;
    }
    drafts.value = { ...drafts.value, [id]: { ...kept, base, isSending: false } };
    return true;
  }

  return {
    saved: (saved) => settle({ base: plainCopy(saved) }),
    failed: () => void settle(),
    entityId: own.now,
  };
}
