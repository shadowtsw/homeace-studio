import { defineStore } from "pinia";
import { shallowRef } from "vue";

import { DETAIL_KIND, type DetailKind } from "@/constants/detailCache";
import type { EntityIdMove } from "@/utils/drafts";
import { createDetailCache, type DetailRequest } from "@/utils/detailCache/detailCache";
import type { ThingRef } from "@/utils/entries/listChanges";

import { useEntriesStore } from "./entriesStore";
import { useLookupsStore } from "./lookupsStore";

/** What stands on the page is from before, and HA has not answered about it since. */
export type WaitingDetail = {
  /** HA said since that something changed, or nobody could hear it. */
  isStale: boolean;
  /** HA did not answer; it is asked again by itself. */
  hasFailed: boolean;
};

/**
 * What HA answered about the entries opened last (0.18, docs/features/detail-cache.md): one opened
 * again stands there at once, and HA is asked all the same. Only in the memory of this page.
 */
export const useDetailCacheStore = defineStore("detailCache", () => {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();

  const cache = createDetailCache({
    now: () => Date.now(),
    // Shown wrong for a moment without a word: a way of HA to change it is missing in the marks
    onDifference: ({ kind, entityId }) =>
      console.warn(
        `Remembered as up to date, but Home Assistant has it otherwise: ${kind}`,
        entityId,
      ),
  });
  /** Per kind the one entry whose remembered state is shown, until HA has answered. */
  const waiting = shallowRef<Partial<Record<DetailKind, WaitingDetail & { entityId: string }>>>({});

  /** With HA's own ID, so that nobody gets what is remembered of who had the entity ID before. */
  function refTo(entityId: string): ThingRef {
    const isIt = (item: ThingRef): boolean => item.entityId === entityId;
    const { entities, disabledEntities } = lookups;
    const listed =
      entriesStore.entries.find(isIt) ?? entities.find(isIt) ?? disabledEntities.find(isIt);
    return { entityId, registryId: listed?.registryId };
  }

  function setWaiting(kind: DetailKind, next: (WaitingDetail & { entityId: string }) | null): void {
    if (!next && !waiting.value[kind]) return;
    waiting.value = { ...waiting.value, [kind]: next ?? undefined };
  }

  // #region For the stores of the details (`remembered.ts`)
  /** An entry is opened (null: none any more). @returns What it had, to show until HA answers. */
  function open(kind: DetailKind, entityId: string | null): unknown {
    const known = entityId === null ? null : cache.recall(kind, refTo(entityId));
    const isStale = known?.isFresh === false;
    setWaiting(kind, known && entityId ? { entityId, isStale, hasFailed: false } : null);
    return known?.answer ?? null;
  }

  function waitingFor(kind: DetailKind, entityId: string): WaitingDetail | null {
    const mine = waiting.value[kind];
    if (mine?.entityId !== entityId) return null;
    return { isStale: mine.isStale, hasFailed: mine.hasFailed };
  }

  /** HA has answered about it: what is shown is no longer from before. */
  function reconciled(kind: DetailKind, entityId: string): void {
    if (waiting.value[kind]?.entityId === entityId) setWaiting(kind, null);
  }

  /** HA did not answer; what is shown from before stays until it does. */
  function failed(kind: DetailKind, entityId: string): void {
    const mine = waiting.value[kind];
    if (mine?.entityId === entityId) setWaiting(kind, { ...mine, hasFailed: true });
  }

  const ask = (kind: DetailKind, entityId: string): DetailRequest =>
    cache.ask(kind, refTo(entityId));

  /** An answer, with the ID the entity has in HA where the answer tells it. @returns What to show. */
  function answered<T extends object>(request: DetailRequest, answer: T): T {
    reconciled(request.kind, request.ref.entityId);
    return cache.keep(request, answer);
  }

  function put(kind: DetailKind, entityId: string, answer: object): void {
    cache.put(kind, refTo(entityId), answer);
    reconciled(kind, entityId);
  }
  // #endregion For the stores of the details

  /**
   * Entries that are gone or have a new entity ID, as a list showed them: nothing of them is
   * remembered, the old entity ID stands in the answers. An open one that waits goes on waiting.
   */
  function follow({
    renamed,
    gone,
  }: {
    renamed: readonly (EntityIdMove & Pick<ThingRef, "registryId">)[];
    gone: readonly ThingRef[];
  }): void {
    forget([
      ...gone,
      ...renamed.flatMap(({ from, to, registryId }) => [
        { entityId: from, registryId },
        { entityId: to, registryId },
      ]),
    ]);
    const isGone = (entityId: string): boolean => gone.some((one) => one.entityId === entityId);
    for (const kind of Object.values(DETAIL_KIND)) {
      const mine = waiting.value[kind];
      if (!mine) continue;
      const to = renamed.find(({ from }) => from === mine.entityId)?.to;
      if (to) setWaiting(kind, { ...mine, entityId: to });
      else if (isGone(mine.entityId)) setWaiting(kind, null);
    }
  }

  const forget = (refs: readonly ThingRef[], kinds?: readonly DetailKind[]): void =>
    cache.forget(refs, kinds);

  return {
    open,
    waitingFor,
    reconciled,
    failed,
    ask,
    answered,
    put,
    follow,
    forget,
    markStale: cache.markStale,
    /** Whether HomeAce hears what changes in HA; without that nothing counts as up to date. */
    setHeard: cache.setTrusted,
    protect: cache.protect,
    sweep: cache.sweep,
    clear: cache.clear,
  };
});
