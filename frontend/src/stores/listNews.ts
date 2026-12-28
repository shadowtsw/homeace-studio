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
  let isChangeOwed = false;
  const owedSwitches = new Set<string>();

  /**
   * A request goes out: after `ids` were only switched, or because anything may have changed.
   *
   * @returns Whether it is still the latest one, for its answer.
   */
  function ask(ids?: readonly string[]): () => boolean {
    if (ids) for (const id of ids) owedSwitches.add(id);
    else isChangeOwed = true;
    const request = ++lastRequest;
    return () => request === lastRequest;
  }

  /** The answer of the latest request is shown: it knows all that was asked for before it. */
  function arrived(): void {
    const ids = [...owedSwitches];
    owedSwitches.clear();
    if (isChangeOwed) tell();
    else if (ids.length > 0) switched.value = ids;
    isChangeOwed = false;
  }

  /** HomeAce changed entries itself, without reading the list. */
  function tell(): void {
    changeCount.value += 1;
  }

  const isOwed = (): boolean => isChangeOwed || owedSwitches.size > 0;

  return { changeCount, switched, ask, arrived, tell, isOwed };
}
