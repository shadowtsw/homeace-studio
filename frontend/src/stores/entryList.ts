import { ref } from "vue";

import type { HaList } from "@/services/api";
import { fetchEntries } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

import { createHaListHead } from "./haListHead";
import { createListNews } from "./listNews";

/** The list of entries and the requests that read it, for `entriesStore`. */
export function createEntryList() {
  const entries = ref<Entry[]>([]);
  const isLoading = ref(false);
  const hasLoadError = ref(false);
  const { listState, isTooLarge, read, readFailed, noteSize } = createHaListHead();
  const news = createListNews();

  /** Requests for the list on their way. */
  let underway = 0;
  /** The last `load` while no answer is shown since: its failure is said, also when overtaken. */
  let unanswered: (() => boolean) | null = null;

  function show(list: HaList<Entry>): void {
    entries.value = read({ list, known: entries.value });
    hasLoadError.value = false;
    unanswered = null;
    news.arrived();
  }

  async function load(): Promise<void> {
    const isLatest = (unanswered = news.ask());
    isLoading.value = true;
    hasLoadError.value = false;
    underway += 1;

    try {
      const answer = await fetchEntries();
      if (isLatest()) show(answer);
    } catch (error) {
      console.error("Loading entries failed", error);
      if (unanswered === isLatest) hasLoadError.value = true;
      if (isLatest()) noteSize(error);
    } finally {
      underway -= 1;
      isLoading.value = false;
    }
  }

  /**
   * Reloads quietly, e.g. after a live change in HA. On an error the list keeps what it had.
   * `switched`: these entries were only switched, set or ran, nothing else changed.
   */
  async function refresh({ switched }: { switched?: readonly string[] } = {}): Promise<void> {
    const isLatest = news.ask(switched);
    underway += 1;

    try {
      const answer = await fetchEntries();
      if (isLatest()) show(answer);
    } catch (error) {
      console.error("Refreshing entries failed", error);
      if (!isLatest()) return;
      if (unanswered) hasLoadError.value = true;
      readFailed(error);
    } finally {
      underway -= 1;
    }
  }

  /** For clocks: never overtakes a request on its way, whose answer or failure the page waits for. */
  const refreshIfIdle: typeof refresh = async (options) =>
    underway > 0 ? undefined : refresh(options);

  /** What was asked for failed: asks again, unless the answer would be too large once more. */
  function refreshIfOwed(): void {
    if (news.isOwed() && !isTooLarge.value) void refreshIfIdle({ switched: [] });
  }

  return {
    entries,
    news,
    isLoading,
    hasLoadError,
    listState,
    isTooLarge,
    load,
    refresh,
    refreshIfIdle,
    refreshIfOwed,
  };
}
