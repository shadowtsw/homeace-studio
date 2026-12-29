import { watch } from "vue";

import { useEntriesStore } from "@/stores/entriesStore";

/**
 * What failed to load while HA was away or starting loads again by itself. The sign is the list of
 * entries: read again after every live message and while HA starts (`useListRetry`), so a fresh one
 * says that HA answers. One try per list and no timer of its own: an error that stays is asked for
 * again only when something changed in HA, never in a circle.
 *
 * @returns One more try without a fresh list, only if it failed: for the minute (`useStudioLoading`).
 * A single request that ran out of time comes with no news from HA, so no list would follow (Fund 146).
 */
export function useLoadAgain({
  isFailed,
  load,
}: {
  isFailed: () => boolean;
  /** Quiet: the page keeps the error until an answer is there. Never throws. */
  load: () => Promise<void>;
}): () => void {
  const entriesStore = useEntriesStore();
  /** The list the last try was made with. */
  let triedWith: unknown = null;
  let isTrying = false;

  async function tryAgain(): Promise<void> {
    if (isTrying) return;
    isTrying = true;
    // A list that came while a try was on its way counts, too: HA may have started only then
    while (isFailed() && triedWith !== entriesStore.entries) {
      triedWith = entriesStore.entries;
      await load();
    }
    isTrying = false;
  }
  watch([isFailed, () => entriesStore.entries], tryAgain);

  return () => {
    // A try on its way asks right now
    if (isTrying) return;
    triedWith = null;
    void tryAgain();
  };
}
