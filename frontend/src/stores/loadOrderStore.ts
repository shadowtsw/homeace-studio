import { defineStore } from "pinia";

/**
 * Keeps the loads of a scene's or a helper's settings behind its saves. A load asked before a save
 * of the same entry ended can answer HA's state from before the save (the user saved, went to
 * another entry and came back meanwhile). Shown after the save, it would put the old state back
 * into the form, and the next save would write it over the newer one. Such an answer is old: the
 * load asks again. The flow editor has the same rule in its own store (editorStore).
 */
export const useLoadOrderStore = defineStore("loadOrder", () => {
  /** Every load and every end of a save gets the next number. */
  let lastNumber = 0;
  /** Per entry, the number its last save ended with. */
  const savedAt = new Map<string, number>();

  /**
   * Loads the entry; an answer asked before a save of it ended is asked again. Twice at most: a
   * second save of the same entry during the second load is not a real case, its own answer shows.
   */
  async function load<T>({
    entityId,
    fetch,
  }: {
    entityId: string;
    fetch: () => Promise<T>;
  }): Promise<T> {
    for (let tries = 1; ; tries++) {
      const asked = ++lastNumber;
      const answer = await fetch();
      const isOld = asked < (savedAt.get(entityId) ?? 0);
      if (!isOld || tries === 2) return answer;
    }
  }

  /** Saves the entry; loads asked before it ends count as old, also when it failed. */
  async function save<T>({
    entityId,
    send,
  }: {
    entityId: string;
    send: () => Promise<T>;
  }): Promise<T> {
    try {
      return await send();
    } finally {
      savedAt.set(entityId, ++lastNumber);
    }
  }

  return { load, save };
});
