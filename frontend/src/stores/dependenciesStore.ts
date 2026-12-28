import { defineStore } from "pinia";
import { ref } from "vue";

import {
  fetchDependencies,
  type Dependencies,
  type UnreadFlow,
} from "@/services/dependenciesService";

/** Dependencies of the open entry; reloaded when the entry or HA changes. */
export const useDependenciesStore = defineStore("dependencies", () => {
  const current = ref<Dependencies | null>(null);
  /**
   * The disabled flows HomeAce could not read, for who asks about `entityId` (the open one, so its
   * dependencies are loaded): a list of its users is not complete without naming them.
   */
  const unreadOf = (entityId: string | undefined): UnreadFlow[] =>
    (entityId && current.value?.entityId === entityId ? current.value.unread : null) ?? [];
  const isLoading = ref(false);
  const hasError = ref(false);
  /** The entry the next result is for; answers for an older one are dropped. */
  let wanted: string | null = null;
  /** Counts the requests: an older answer never replaces a newer one of the same entry. */
  let latestRequest = 0;

  async function load(entityId: string | null): Promise<void> {
    wanted = entityId;
    const request = ++latestRequest;
    const isLatest = (): boolean => request === latestRequest;

    if (!entityId) {
      current.value = null;
      return;
    }

    if (current.value?.entityId !== entityId) current.value = null;
    isLoading.value = true;
    hasError.value = false;

    try {
      const result = await fetchDependencies(entityId);
      if (isLatest()) current.value = result;
    } catch (error) {
      console.error("Loading the dependencies failed", error);
      if (isLatest()) hasError.value = true;
    } finally {
      if (isLatest()) isLoading.value = false;
    }
  }

  /** After a change in HA, quietly. */
  function refresh(): Promise<void> {
    return wanted ? load(wanted) : Promise.resolve();
  }

  /** Asks again after a failed try. */
  function loadIfOwed(): void {
    if (hasError.value) void refresh();
  }

  return { current, unreadOf, isLoading, hasError, load, loadIfOwed, refresh };
});
