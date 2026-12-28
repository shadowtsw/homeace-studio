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

  /** Requests for the list on their way, by number; and the one whose answer is shown. */
  const underway = new Set<number>();
  let shown = 0;
  /**
   * The last `load` while no answer is shown since: its failure is said, also when overtaken. Its
   * good answer waits here for a newer request, and is shown should that one fail.
   */
  let asked: { request: number; answer?: HaList<Entry> } | null = null;

  const isNewest = (request: number): boolean =>
    request > shown && ![...underway].some((other) => other > request);

  function show({ request, answer }: { request: number; answer: HaList<Entry> }): void {
    entries.value = read({ list: answer, known: entries.value });
    hasLoadError.value = false;
    if (asked?.answer) isLoading.value = false;
    asked = null;
    shown = request;
    news.arrived(request);
  }

  async function load(): Promise<void> {
    const request = news.ask();
    const mine: typeof asked = (asked = { request });
    isLoading.value = true;
    hasLoadError.value = false;
    underway.add(request);

    try {
      const answer = await fetchEntries();
      if (isNewest(request)) show({ request, answer });
      else if (asked === mine) mine.answer = answer;
    } catch (error) {
      console.error("Loading entries failed", error);
      if (asked === mine) hasLoadError.value = true;
      if (isNewest(request)) noteSize(error);
    } finally {
      underway.delete(request);
      if (asked !== mine || !mine.answer) isLoading.value = false;
    }
  }

  /**
   * Reloads quietly, e.g. after a live change in HA. On an error the list keeps what it had.
   * `switched`: these entries were only switched, set or ran, nothing else changed.
   */
  async function refresh({ switched }: { switched?: readonly string[] } = {}): Promise<void> {
    const request = news.ask(switched);
    underway.add(request);

    try {
      const answer = await fetchEntries();
      if (isNewest(request)) show({ request, answer });
    } catch (error) {
      console.error("Refreshing entries failed", error);
      if (!isNewest(request)) return;
      if (asked?.answer) show({ request: asked.request, answer: asked.answer });
      readFailed(error);
    } finally {
      underway.delete(request);
    }
  }

  /** For clocks: never overtakes a request on its way, whose answer or failure the page waits for. */
  const refreshIfIdle: typeof refresh = async (options) =>
    underway.size > 0 ? undefined : refresh(options);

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
