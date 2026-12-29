import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import type { DetailKind } from "@/constants/detailCache";
import { isPassing } from "@/services/api";
import type { DetailRequest } from "@/utils/detailCache/detailCache";
import type { ThingRef } from "@/utils/entries/listChanges";

import { useDetailCacheStore, type WaitingDetail } from "./detailCacheStore";

/** What a failed request means for a state shown from before. */
export type AfterFailure =
  /** HA was away: it stays, and the page says so. The store tells no error of its own. */
  | "kept"
  /** HA has nothing to show any more: it must go. */
  | "dropped"
  /** Nothing from before is shown. */
  | "none";

/**
 * One kind of answer in the details' memory (`detailCacheStore`), for the store that loads it:
 * `open` when another entry is opened, `ask` before every request, `keep` with its answer.
 */
export function createRemembered<T extends object>({
  kind,
  load,
}: {
  kind: DetailKind;
  /** Asks HA again about this one, quietly, after it was away. */
  load: (entityId: string) => Promise<void>;
}) {
  const cache = useDetailCacheStore();
  cache.register(kind, load);
  /** What is shown is from before; for the entry opened last. */
  const waiting = (): WaitingDetail | null => {
    const openId = cache.openIdOf(kind);
    return openId === null ? null : cache.waitingFor(kind, openId);
  };

  const askAgain = useLoadAgain({
    isFailed: () => waiting()?.hasFailed === true,
    load: async () => {
      const openId = cache.openIdOf(kind);
      if (openId !== null) await load(openId);
    },
  });

  return {
    /** Another entry is opened, null: none. @returns What it had before, until HA answers. */
    open: (entityId: string | null): T | null => cache.open(kind, entityId) as T | null,
    /** What is shown is from before, and HA has not answered yet. */
    isWaiting: (): boolean => waiting() !== null,
    ask: (entityId: string): DetailRequest => cache.ask(kind, entityId),
    /** @returns What to show: the object known before when the answer says the same. */
    keep: (request: DetailRequest, answer: T): T => cache.answered(request, answer),
    /** HomeAce wrote it, and this is HA's answer to that. */
    put: (entityId: string, answer: T): void => cache.put(kind, entityId, answer),
    forget: (ref: ThingRef): void => cache.forget([ref], [kind]),
    fail(entityId: string | null, error: unknown): AfterFailure {
      if (entityId === null) return "none";
      const wasWaiting = cache.waitingFor(kind, entityId) !== null;
      if (isPassing(error)) {
        cache.failed(kind, entityId);
        return wasWaiting ? "kept" : "none";
      }
      cache.forget([{ entityId }], [kind]);
      cache.reconciled(kind, entityId);
      return wasWaiting ? "dropped" : "none";
    },
    /** One more try, only if what is shown is from before and the last one failed. */
    askAgain,
    /** What is shown is HA's by now, though no answer brought it (a save did). */
    reconciled: (entityId: string): void => cache.reconciled(kind, entityId),
  };
}
