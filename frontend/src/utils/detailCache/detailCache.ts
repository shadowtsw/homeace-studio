import {
  DETAIL_CACHE_MAX_AGE_MS,
  DETAIL_CACHE_MAX_ANSWER,
  DETAIL_CACHE_MAX_ENTRIES,
  DETAIL_CACHE_MAX_TOTAL,
  DETAIL_KIND,
  type DetailKind,
} from "@/constants/detailCache";
import { isSameThing, refOf, type ThingRef } from "@/utils/entries/listChanges";

import { fingerprintOf } from "./fingerprint";
import { isExpired as isRecordExpired, overflowOf, type DetailRecord } from "./records";
import { createStaleMarks, type StaleScope } from "./staleMarks";

const ALL_KINDS = Object.values(DETAIL_KIND);

/** A request on its way: about whom, and its place in the order of everything that happens. */
export type DetailRequest = { kind: DetailKind; ref: ThingRef; asked: number };

export type RecalledDetail = { answer: unknown; isFresh: boolean };

type DetailCacheOptions = {
  now: () => number;
  /** A fresh answer HA has otherwise by now: what made it old is not known here. */
  onDifference?: (what: { kind: DetailKind; entityId: string }) => void;
  maxEntries?: number;
  maxAge?: number;
  maxAnswer?: number;
  maxTotal?: number;
};

export type DetailCache = ReturnType<typeof createDetailCache>;

/**
 * HA's answers about entries that were open, so that one opened again stands there at once while HA
 * is asked anew. An entry is known by HA's own ID (`isSameThing`), and only found under the entity
 * ID it had: the answers carry it. Requests and changes share one row of numbers, so an answer
 * asked for before a change is never taken for fresh.
 */
export function createDetailCache({
  now,
  onDifference = () => undefined,
  maxEntries = DETAIL_CACHE_MAX_ENTRIES,
  maxAge = DETAIL_CACHE_MAX_AGE_MS,
  maxAnswer = DETAIL_CACHE_MAX_ANSWER,
  maxTotal = DETAIL_CACHE_MAX_TOTAL,
}: DetailCacheOptions) {
  let records: DetailRecord[] = [];
  let last = 0;
  const changes = createStaleMarks();
  /** Answers asked for before that are not remembered: the entry was forgotten meanwhile. */
  const forgettings = createStaleMarks();
  /** HA is heard: only then an answer can be known to be up to date. */
  let isTrusted = false;
  let pinned: ReadonlySet<string> = new Set();
  let open: ReadonlySet<string> = new Set();

  const recordOf = (ref: ThingRef): DetailRecord | undefined =>
    records.find((record) => record.ref.entityId === ref.entityId && isSameThing(record.ref, ref));
  const isPinned = ({ ref }: DetailRecord): boolean => pinned.has(ref.entityId);
  const isTooOld = (record: DetailRecord): boolean =>
    !isPinned(record) && isRecordExpired({ record, now: now(), maxAge });

  function drop(isLeaving: (record: DetailRecord) => boolean): void {
    records = records.filter((record) => !isLeaving(record));
  }

  // #region Use
  /** What is remembered of this kind; looking at it is a use of the entry. */
  function recall(kind: DetailKind, ref: ThingRef): RecalledDetail | null {
    const record = recordOf(ref);
    if (!record) return null;
    if (isTooOld(record)) {
      drop((one) => one === record);
      return null;
    }
    record.usedAt = now();
    const slot = record.slots.get(kind);
    return slot ? { answer: slot.answer, isFresh: slot.isFresh } : null;
  }

  /** The user looks at the entry or edits it: its 60 minutes start again. */
  function touch(ref: ThingRef): void {
    const record = recordOf(ref);
    if (record) record.usedAt = now();
  }

  /** Nobody used it for too long; false for one that is not remembered at all. */
  function isExpired(ref: ThingRef): boolean {
    const record = recordOf(ref);
    return record !== undefined && isTooOld(record);
  }
  // #endregion Use

  // #region Answers
  const ask = (kind: DetailKind, ref: ThingRef): DetailRequest => ({
    kind,
    ref: refOf(ref),
    asked: ++last,
  });

  /**
   * HA answered.
   *
   * @returns What to show: the answer, or the one known before when nothing in it is different. The
   *   page then keeps the same object and redraws nothing.
   */
  function keep<T extends object>({ kind, ref, asked }: DetailRequest, answer: T): T {
    if (maxEntries === 0 || asked <= forgettings.last(kind, ref.entityId)) return answer;

    const known = recordOf(ref)?.slots.get(kind);
    // What is known was asked for later, or HomeAce wrote it meanwhile
    if (known && asked < known.asked) return known.answer as T;

    const { print, size } = fingerprintOf(answer);
    if (size > maxAnswer) {
      forget([ref], [kind]);
      return answer;
    }

    const isFresh = isTrusted && asked > changes.last(kind, ref.entityId);
    const isSame = known?.print === print;
    if (known?.isFresh && isFresh && !isSame) onDifference({ kind, entityId: ref.entityId });

    const shown = isSame ? (known?.answer as T) : answer;
    const record = recordOf(ref) ?? addRecord(ref);
    record.slots.set(kind, { answer: shown, print, size, isFresh, asked });
    const leaving = overflowOf({
      records,
      latest: record,
      rankOf: (one) => (isPinned(one) ? 2 : Number(open.has(one.ref.entityId))),
      maxEntries,
      maxTotal,
    });
    drop((one) => leaving.includes(one));
    return shown;
  }

  function addRecord(ref: ThingRef): DetailRecord {
    const record: DetailRecord = { ref: refOf(ref), usedAt: now(), slots: new Map() };
    // One without HA's own ID, or of whoever had the entity ID before, makes room
    drop((one) => one.ref.entityId === ref.entityId || isSameThing(one.ref, ref));
    records.push(record);
    return record;
  }

  /** HomeAce wrote it itself and has HA's answer to that: nothing asked for before is newer. */
  function put(kind: DetailKind, ref: ThingRef, answer: object): void {
    recordOf(ref)?.slots.delete(kind);
    keep(ask(kind, ref), answer);
  }
  // #endregion Answers

  // #region Changes
  /** Something may be different in HA. It is still shown when opened again, but said to be old. */
  function markStale({ kinds = ALL_KINDS, entityIds }: StaleScope = {}): void {
    changes.mark({ kinds, entityIds, at: ++last });
    const named = entityIds && new Set(entityIds);
    for (const { ref, slots } of records) {
      if (named && !named.has(ref.entityId)) continue;
      for (const kind of kinds) {
        const slot = slots.get(kind);
        if (slot) slot.isFresh = false;
      }
    }
  }

  /** Whether HA's changes are heard; what happened while they were not is unknown. */
  function setTrusted(isHeard: boolean): void {
    if (isHeard === isTrusted) return;
    isTrusted = isHeard;
    markStale();
  }

  /** These are not remembered any more, found by either of their IDs, nor what is on its way. */
  function forget(refs: readonly ThingRef[], kinds: readonly DetailKind[] = ALL_KINDS): void {
    const isMeant = ({ ref }: DetailRecord): boolean =>
      refs.some((one) => one.entityId === ref.entityId || isSameThing(one, ref));
    const entityIds = [
      ...refs.map(({ entityId }) => entityId),
      ...records.filter(isMeant).map(({ ref }) => ref.entityId),
    ];
    forgettings.mark({ kinds, entityIds, at: ++last });
    for (const record of records.filter(isMeant)) {
      for (const kind of kinds) record.slots.delete(kind);
    }
    drop(({ slots }) => slots.size === 0);
  }

  function clear(): void {
    records = [];
    forgettings.mark({ kinds: ALL_KINDS, at: ++last });
  }
  // #endregion Changes

  // #region Limits
  /** `pinned`: entries with unsaved edits, they never get too old. `open`: in the open tabs. */
  function protect(who: { pinned: Iterable<string>; open: Iterable<string> }): void {
    pinned = new Set(who.pinned);
    open = new Set(who.open);
  }

  /** Throws away what nobody used for too long, except these; asks HA nothing. */
  const sweep = (kept: readonly ThingRef[] = []): void =>
    drop((record) => isTooOld(record) && !kept.some((ref) => recordOf(ref) === record));
  // #endregion Limits

  return {
    recall,
    touch,
    isExpired,
    ask,
    keep,
    put,
    markStale,
    setTrusted,
    forget,
    clear,
    protect,
    sweep,
    has: (ref: ThingRef): boolean => recordOf(ref) !== undefined,
    size: (): number => records.length,
  };
}
