import { defineStore } from "pinia";

/** A load asks HA at most this often; only a save ending during each of them gets there. */
const MAX_TRIES = 3;

/**
 * Keeps the loads of an entry's settings (scene, helper, template, group, values of a blueprint)
 * behind its saves. An answer asked before a save of the same entry ended can carry HA's state
 * from before it: the user saved, went to another tab or entry and came back meanwhile. Shown, it
 * would say "unsaved" for what is saved, and the next save would write the old state over the newer
 * one. So a load waits for the save that runs, and asks again when one ended since it asked. The
 * flow editor has the same rule in its own store (editorStore).
 */
export const useLoadOrderStore = defineStore("loadOrder", () => {
  /** Every load and every end of a save gets the next number. */
  let lastNumber = 0;
  /** Per entry, the number its last save ended with. */
  const savedAt = new Map<string, number>();
  /** Per entry, the saves HA has not answered yet. */
  const running = new Map<string, Set<Promise<unknown>>>();

  /**
   * Loads the entry as it is after every save of it. Never waits for good: a request gives up after
   * a minute (`GIVE_UP_REQUEST_MS`, services/requestWatch), and a save that failed has ended, too.
   */
  async function load<T>({
    entityId,
    fetch,
  }: {
    entityId: string;
    fetch: () => Promise<T>;
  }): Promise<T> {
    for (let tries = 1; ; tries++) {
      const saves = running.get(entityId);
      if (saves) await Promise.allSettled(saves);

      const asked = ++lastNumber;
      const answer = await fetch();
      const isOld = running.has(entityId) || asked < (savedAt.get(entityId) ?? 0);
      if (!isOld || tries === MAX_TRIES) return answer;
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
    const sending = send();
    const saves = running.get(entityId) ?? new Set();
    running.set(entityId, saves.add(sending));
    try {
      return await sending;
    } finally {
      savedAt.set(entityId, ++lastNumber);
      saves.delete(sending);
      if (saves.size === 0) running.delete(entityId);
    }
  }

  return { load, save };
});
