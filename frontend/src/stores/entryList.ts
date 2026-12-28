import { ref } from "vue";

import type { HaList } from "@/services/api";
import { fetchEntries } from "@/services/entriesService";
import type { Entry } from "@/types/entry";
import { hasOnlyLiveState } from "@/utils/entries/entryActions";
import type { LiveState } from "@/utils/live/liveStates";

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
  /** Values that came while a request was on its way: its answer may have been read before them. */
  const heard = new Map<string, string>();

  const isNewest = (request: number): boolean =>
    request > shown && ![...underway].some((other) => other > request);

  function show({ request, answer }: { request: number; answer: HaList<Entry> }): void {
    entries.value = read({ list: answer, known: entries.value });
    writeStates(heard);
    hasLoadError.value = false;
    if (asked?.answer) isLoading.value = false;
    asked = null;
    shown = request;
    news.arrived(request);
  }

  function settle(request: number): void {
    underway.delete(request);
    if (underway.size === 0) heard.clear();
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
      settle(request);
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
      settle(request);
    }
  }

  /** For clocks: never overtakes a request on its way, whose answer or failure the page waits for. */
  const refreshIfIdle: typeof refresh = async (options) =>
    underway.size > 0 ? undefined : refresh(options);

  /** What was asked for failed: asks again, unless the answer would be too large once more. */
  function refreshIfOwed(): void {
    if (news.isOwed() && !isTooLarge.value) void refreshIfIdle({ switched: [] });
  }

  function writeStates(stateById: ReadonlyMap<string, string>): void {
    if (stateById.size === 0) return;
    for (const entry of entries.value) {
      const state = stateById.get(entry.entityId);
      if (state !== undefined && hasOnlyLiveState(entry)) entry.state = state;
    }
  }

  /**
   * New values (the live message "states"), written in place: no request, and no news of a change.
   * Only for helpers HA does not manage itself; every other entry has a message of its own.
   */
  function applyStates(states: readonly LiveState[]): void {
    const stateById = new Map(states.map(({ entityId, state }) => [entityId, state]));
    writeStates(stateById);
    if (underway.size > 0) for (const [id, state] of stateById) heard.set(id, state);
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
    applyStates,
  };
}
