import type { DetailKind } from "@/constants/detailCache";

/** Named entries kept one by one; beyond that a change counts for all of them. */
const MAX_NAMED = 1_000;

/** What may have changed; what is left out means all of it. */
export type StaleScope = { kinds?: readonly DetailKind[]; entityIds?: readonly string[] };

/**
 * When something last may have changed, in the numbers the requests have too: an answer asked for
 * before that is old, also when it arrives later or is the first about its entry.
 */
export function createStaleMarks() {
  const ofAll = new Map<DetailKind, number>();
  const ofOne = new Map<string, number>();
  const keyOf = (kind: DetailKind, entityId: string): string => `${kind} ${entityId}`;

  function mark({
    kinds,
    entityIds,
    at,
  }: {
    kinds: readonly DetailKind[];
    entityIds?: readonly string[];
    at: number;
  }): void {
    for (const kind of kinds) {
      if (entityIds) for (const entityId of entityIds) ofOne.set(keyOf(kind, entityId), at);
      else ofAll.set(kind, at);
    }
    if (ofOne.size <= MAX_NAMED) return;
    for (const [key, marked] of ofOne) {
      const kind = key.slice(0, key.indexOf(" ")) as DetailKind;
      ofAll.set(kind, Math.max(ofAll.get(kind) ?? 0, marked));
    }
    ofOne.clear();
  }

  /** The number of the last change that may be in this answer's entry. */
  const last = (kind: DetailKind, entityId: string): number =>
    Math.max(ofAll.get(kind) ?? 0, ofOne.get(keyOf(kind, entityId)) ?? 0);

  return { mark, last };
}
