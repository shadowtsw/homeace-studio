import { computed, onScopeDispose, watch } from "vue";

import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { LIST_STATE, type ListState } from "@/utils/live/haList";

/** The first look follows soon, the next ones ever later: HA may hang in its start for long. */
export const FIRST_RETRY_MS = 5_000;
export const LAST_RETRY_MS = 60_000;

/**
 * Reads HA's lists again, quietly, while they are not whole: HA was still starting, reading them
 * again after a live message failed, or restored tabs wait for a list that failed. The live updates
 * say when HA has started, but not to a page that lost its connection just then (HomeAce and HA
 * started together). A list too large to read is left to the live updates.
 */
export function useListRetry(): void {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const detailTabs = useDetailTabsStore();

  const UNFINISHED: readonly ListState[] = [LIST_STATE.starting, LIST_STATE.outdated];
  type List = { listState: ListState; isTooLarge: boolean };
  const isWanted = (list: List): boolean => list.listState !== LIST_STATE.whole && !list.isTooLarge;
  /** Whether a list has something to wait for. One nobody has asked for yet only counts for tabs. */
  const isOpen = computed(() =>
    [entriesStore, lookups]
      .filter(isWanted)
      .some(({ listState }) => detailTabs.isWaiting || UNFINISHED.includes(listState)),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;

  function retryIn(delay: number): void {
    const mine = setTimeout(async () => {
      await Promise.all([
        isWanted(entriesStore) ? entriesStore.refreshIfIdle() : null,
        isWanted(lookups) ? lookups.loadEntities(true) : null,
      ]);
      if (timer === mine) retryIn(Math.min(delay * 2, LAST_RETRY_MS));
    }, delay);
    timer = mine;
  }

  function stop(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  watch(
    isOpen,
    () => {
      stop();
      if (isOpen.value) retryIn(FIRST_RETRY_MS);
    },
    { immediate: true },
  );
  // HA has started, says the first list: no need to wait for the next look at the other one
  watch(
    () => entriesStore.listState,
    (state) => {
      const isOther = lookups.listState === LIST_STATE.starting;
      if (state === LIST_STATE.whole && isOther) void lookups.loadEntities(true);
    },
  );
  onScopeDispose(stop);
}
