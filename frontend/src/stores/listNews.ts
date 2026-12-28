import { ref, shallowRef } from "vue";

/**
 * What a fresh list of entries is news of, for whatever is made from the entries (check-up,
 * dependencies, blueprints, …). The list itself is a new one with every answer, also after a
 * switch, so it cannot say that. What was asked for stays owed until an answer is shown: one that
 * was overtaken or failed is made up for by the next.
 */
export function createListNews() {
  /** Goes up when more than a state may have changed: everything made from the entries is old. */
  const changeCount = ref(0);
  /** The entries that were switched, set or ran since the answer before, when it was only that. */
  const switched = shallowRef<readonly string[]>([]);

  /**
   * Counts the requests. Moving, switching and live changes reload side by side; an answer that
   * arrives after a newer one would show the older list again (review B3-02).
   */
  let lastRequest = 0;
  /** The requests for a real change none of whose answers is shown yet. */
  let owedChanges: number[] = [];
  /** Entity ID → the last request after it was switched. */
  const owedSwitches = new Map<string, number>();

  /**
   * A request goes out: after `ids` were only switched, or because anything may have changed.
   *
   * @returns Its number, for `arrived`; whatever is asked later has a higher one.
   */
  function ask(ids?: readonly string[]): number {
    const request = ++lastRequest;
    if (ids) for (const id of ids) owedSwitches.set(id, request);
    else owedChanges.push(request);
    return request;
  }

  /** The answer of this request is shown: it knows all that was asked for up to it. */
  function arrived(request: number): void {
    const ids = [...owedSwitches].flatMap(([id, asked]) => (asked <= request ? [id] : []));
    for (const id of ids) owedSwitches.delete(id);
    const later = owedChanges.filter((asked) => asked > request);
    if (later.length < owedChanges.length) tell();
    else if (ids.length > 0) switched.value = ids;
    owedChanges = later;
  }

  /** HomeAce changed entries itself, without reading the list. */
  function tell(): void {
    changeCount.value += 1;
  }

  const isOwed = (): boolean => owedChanges.length > 0 || owedSwitches.size > 0;

  return { changeCount, switched, ask, arrived, tell, isOwed };
}
