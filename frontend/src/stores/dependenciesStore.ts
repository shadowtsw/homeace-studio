import { defineStore } from "pinia";
import { ref } from "vue";

import {
  fetchDependencies,
  type Dependencies,
  type UnreadFlow,
} from "@/services/dependenciesService";

import { createFreshLoadOf } from "./freshLoadOf";

/** Dependencies of the open entry; reloaded when the entry or HA changes. */
export const useDependenciesStore = defineStore("dependencies", () => {
  const current = ref<Dependencies | null>(null);
  /**
   * The disabled flows HomeAce could not read, for who asks about `entityId` (the open one, so its
   * dependencies are loaded): a list of its users is not complete without naming them.
   */
  const unreadOf = (entityId: string | undefined): UnreadFlow[] =>
    (entityId && current.value?.entityId === entityId ? current.value.unread : null) ?? [];
  const hasError = ref(false);
  const reading = createFreshLoadOf({
    read: async (entityId) => {
      const result = await fetchDependencies(entityId);
      return () => {
        current.value = result;
        hasError.value = false;
      };
    },
    onError: (error) => {
      console.error("Loading the dependencies failed", error);
      hasError.value = true;
    },
  });
  const { isLoading, loadIfOwed } = reading;

  function load(entityId: string | null): Promise<void> {
    if (current.value?.entityId !== entityId) current.value = null;
    hasError.value = false;
    return reading.load(entityId);
  }

  /** After a change in HA or the minute, quietly: an error stands until an answer is here. */
  const refresh = reading.refresh;

  return { current, unreadOf, isLoading, hasError, load, loadIfOwed, refresh };
});
