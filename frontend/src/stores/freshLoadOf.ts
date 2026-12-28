import { computed, shallowRef, type ComputedRef } from "vue";

import { createFreshLoad, type FreshLoad } from "./freshLoad";

export type FreshLoadOf = {
  /** Reads what belongs to this one; null: nothing is open any more. Settles like `FreshLoad.load`. */
  load: (id: string | null) => Promise<void>;
  /** Reads the open one again; nothing to do without one. */
  refresh: () => Promise<void>;
  /** Asks again after a failed try. */
  loadIfOwed: () => void;
  /** From now on this one is open, without reading it yet: it has a new entity ID. */
  follow: (id: string | null) => void;
  /** The one that is open. */
  wanted: () => string | null;
  isLoading: ComputedRef<boolean>;
};

/**
 * {@link createFreshLoad} for what belongs to the open entry or entity: its answers keep their order,
 * and another one never waits for an answer about the one before, which is dropped.
 */
export function createFreshLoadOf({
  read,
  onError,
}: {
  /** Asks, and gives back how to show the answer: called only while this one is still open. */
  read: (id: string) => Promise<() => void>;
  onError: (error: unknown) => void;
}): FreshLoadOf {
  let wanted: string | null = null;
  const current = shallowRef<FreshLoad | null>(null);

  function follow(id: string | null): void {
    if (id === wanted) return;
    wanted = id;
    current.value = id === null ? null : loadOf(id);
  }

  function loadOf(id: string): FreshLoad {
    const isWanted = (): boolean => current.value === mine;
    const mine = createFreshLoad({
      read: async () => {
        if (!isWanted()) return;
        const show = await read(id);
        if (isWanted()) show();
      },
      onError: (error) => {
        if (isWanted()) onError(error);
      },
    });
    return mine;
  }

  async function load(id: string | null): Promise<void> {
    follow(id);
    await current.value?.load();
  }

  return {
    load,
    refresh: () => load(wanted),
    loadIfOwed: () => current.value?.loadIfOwed(),
    follow,
    wanted: () => wanted,
    isLoading: computed(() => current.value?.isLoading.value ?? false),
  };
}
