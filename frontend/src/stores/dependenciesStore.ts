import { defineStore } from "pinia";
import { ref } from "vue";

import { DETAIL_KIND } from "@/constants/detailCache";
import { fetchDependencies, type Dependencies } from "@/services/dependenciesService";

import { createFreshLoadOf } from "./freshLoadOf";
import { createRemembered } from "./remembered";

/** Dependencies of the open entry; reloaded when the entry or HA changes. */
export const useDependenciesStore = defineStore("dependencies", () => {
  const current = ref<Dependencies | null>(null);
  const hasError = ref(false);
  const remembered = createRemembered<Dependencies>({
    kind: DETAIL_KIND.dependencies,
    load: () => reading.refresh(),
  });
  const reading = createFreshLoadOf({
    read: async (entityId) => {
      const request = remembered.ask(entityId);
      const result = await fetchDependencies(entityId);
      return () => {
        current.value = remembered.keep(request, result);
        hasError.value = false;
      };
    },
    onError: (error) => {
      console.error("Loading the dependencies failed", error);
      const after = remembered.fail(reading.wanted(), error);
      if (after === "dropped") current.value = null;
      hasError.value = after !== "kept";
    },
  });
  const { isLoading, loadIfOwed } = reading;

  function load(entityId: string | null): Promise<void> {
    if (current.value?.entityId !== entityId) current.value = remembered.open(entityId);
    hasError.value = false;
    return reading.load(entityId);
  }

  /** After a change in HA or the minute, quietly: an error stands until an answer is here. */
  const refresh = reading.refresh;

  return { current, isLoading, hasError, load, loadIfOwed, refresh };
});
