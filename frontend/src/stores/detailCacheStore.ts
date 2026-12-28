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
  /** Per kind the entry opened last, and how its store asks HA again without a word. */
  const openIds = new Map<DetailKind, string | null>();
  const loaders = new Map<DetailKind, (entityId: string) => Promise<void>>();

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
  const register = (kind: DetailKind, load: (entityId: string) => Promise<void>): void =>
    void loaders.set(kind, load);
  const openIdOf = (kind: DetailKind): string | null => openIds.get(kind) ?? null;

  /** An entry is opened (null: none any more). @returns What it had, to show until HA answers. */
  function open(kind: DetailKind, entityId: string | null): unknown {
    openIds.set(kind, entityId);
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

  /** The same for all that the page shows of it, or for some kinds: old if one is, and so on. */
  function waitingOf(
    entityId: string,
    kinds: readonly DetailKind[] = Object.values(DETAIL_KIND),
  ): WaitingDetail | null {
    const those = kinds.flatMap((kind) => waitingFor(kind, entityId) ?? []);
    if (those.length === 0) return null;
    return {
      isStale: those.some(({ isStale }) => isStale),
      hasFailed: those.some(({ hasFailed }) => hasFailed),
    };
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

  // #region Use
  /** The user looks at it or edits it. */
  const touch = (entityId: string): void => cache.touch(refTo(entityId));
  /** Nobody did for so long that its state must not be taken for today's. */
  const isExpired = (entityId: string): boolean => cache.isExpired(refTo(entityId));

  /**
   * The open entry stands on the page from long ago: it stays, counts as old, and HA is asked. What
   * is not on the page (its versions, while that tab was never opened) is not asked for.
   */
  function reconcile(entityId: string): void {
    const ref = refTo(entityId);
    cache.touch(ref);
    cache.markStale({ entityIds: [entityId] });
    for (const [kind, load] of loaders) {
      if (openIds.get(kind) !== entityId) continue;
      if (cache.recall(kind, ref)) setWaiting(kind, { entityId, isStale: true, hasFailed: false });
      void load(entityId);
    }
  }

  /** Throws away what nobody used for too long, but never the one on the page. */
  function sweep(shownId: string | null): void {
    cache.sweep(shownId === null ? [] : [refTo(shownId)]);
  }
  // #endregion Use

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
    const movedTo = (entityId: string | null): string | undefined =>
      renamed.find(({ from }) => from === entityId)?.to;
    for (const kind of Object.values(DETAIL_KIND)) {
      openIds.set(kind, movedTo(openIdOf(kind)) ?? openIdOf(kind));
      const mine = waiting.value[kind];
      if (!mine) continue;
      const to = movedTo(mine.entityId);
      if (to) setWaiting(kind, { ...mine, entityId: to });
      else if (isGone(mine.entityId)) setWaiting(kind, null);
    }
  }

  const forget = (refs: readonly ThingRef[], kinds?: readonly DetailKind[]): void =>
    cache.forget(refs, kinds);

  return {
    register,
    openIdOf,
    open,
    waitingFor,
    waitingOf,
    reconciled,
    failed,
    ask,
    answered,
    put,
    touch,
    isExpired,
    reconcile,
    sweep,
    follow,
    forget,
    markStale: cache.markStale,
    /** Whether HomeAce hears what changes in HA; without that nothing counts as up to date. */
    setHeard: cache.setTrusted,
    protect: cache.protect,
    clear: cache.clear,
    size: cache.size,
  };
});
