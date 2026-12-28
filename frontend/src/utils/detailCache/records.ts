import type { DetailKind } from "@/constants/detailCache";
import type { ThingRef } from "@/utils/entries/listChanges";

/** One answer of HA as it was remembered. */
export type DetailSlot = {
  /** Shared with the page: nobody changes it in place. */
  answer: unknown;
  print: string;
  size: number;
  /** Nothing HA said since tells that it may be old. */
  isFresh: boolean;
  /** The number of the request it answered. */
  asked: number;
};

/** What is remembered of one entry or entity. */
export type DetailRecord = {
  ref: ThingRef;
  /** When the user last looked at it or edited it. */
  usedAt: number;
  slots: Map<DetailKind, DetailSlot>;
};

/** Too long unused. A clock that was set back counts as that, or it would stay young for hours. */
export const isExpired = ({
  record,
  now,
  maxAge,
}: {
  record: Pick<DetailRecord, "usedAt">;
  now: number;
  maxAge: number;
}): boolean => now - record.usedAt >= maxAge || now < record.usedAt;

const sizeOf = (record: DetailRecord): number =>
  [...record.slots.values()].reduce((sum, { size }) => sum + size, 0);

type OverflowOptions = {
  records: readonly DetailRecord[];
  /** The one that must stay: it was answered just now. */
  latest: DetailRecord;
  /** 0 goes first; open tabs and unsaved edits are higher. */
  rankOf: (record: DetailRecord) => number;
  maxEntries: number;
  maxTotal: number;
};

/**
 * Who has to go until the rest is within the limits: the one unused for longest first, open tabs
 * late, entries with unsaved edits last.
 */
export function overflowOf({
  records,
  latest,
  rankOf,
  maxEntries,
  maxTotal,
}: OverflowOptions): DetailRecord[] {
  const order = records
    .filter((record) => record !== latest)
    .sort((first, second) => rankOf(first) - rankOf(second) || first.usedAt - second.usedAt);
  let count = records.length;
  let total = records.reduce((sum, record) => sum + sizeOf(record), 0);

  const leaving: DetailRecord[] = [];
  for (const record of order) {
    if (count <= maxEntries && total <= maxTotal) break;
    leaving.push(record);
    count -= 1;
    total -= sizeOf(record);
  }
  return leaving;
}
