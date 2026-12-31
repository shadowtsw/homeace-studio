import { computed, ref, shallowRef, watch, type ComputedRef } from "vue";

import {
  fetchDependencies,
  type Dependencies,
  type DependencyUser,
  type UnreadFlow,
} from "@/services/dependenciesService";
import { useDependenciesStore } from "@/stores/dependenciesStore";

/** A usual answer is there sooner; a line for it would only flash and move the buttons. */
export const SAY_AFTER_MS = 300;

export type AskedUsers = {
  users: ComputedRef<DependencyUser[]>;
  /** What HomeAce could not read: the list of users is not complete without naming it. */
  unread: ComputedRef<UnreadFlow[]>;
  /** Nobody knows yet who uses it: not the moment to say yes. */
  isSearching: ComputedRef<boolean>;
  /** The search takes long enough to say so. */
  isSlow: ComputedRef<boolean>;
  /** HA or HomeAce gave no answer: said in the dialog, which stays usable. */
  hasFailed: ComputedRef<boolean>;
};

/**
 * Who uses the entity a dialog asks about ("Löschen?", "Deaktivieren?", "Schalter anzeigen als …").
 * Mostly it is the open entry and its dependencies are there; asked from the list they are not, so
 * they are asked for here and the dialog waits for them (0.18): a yes before that would miss the
 * warning.
 */
export function useAskedUsers(entityId: () => string | undefined): AskedUsers {
  const dependencies = useDependenciesStore();
  const answer = shallowRef<Dependencies | null>(null);
  const isWithoutAnswer = ref(false);
  const isLate = ref(false);

  /** The open entry's, kept up to date by the store, else what was answered here. */
  const known = computed(() => {
    const wanted = entityId();
    const isWanted = (item: Dependencies | null) => item !== null && item.entityId === wanted;
    return [dependencies.current, answer.value].find(isWanted) ?? null;
  });
  const isSearching = computed(
    () => entityId() !== undefined && known.value === null && !isWithoutAnswer.value,
  );

  watch(
    entityId,
    async (wanted, _before, onCleanup) => {
      // Kept as well: the store may drop its own while the dialog is still open
      answer.value = known.value;
      isWithoutAnswer.value = false;
      isLate.value = false;
      if (wanted === undefined || answer.value) return;

      let isStillAsked = true;
      const timer = setTimeout(() => (isLate.value = true), SAY_AFTER_MS);
      onCleanup(() => {
        isStillAsked = false;
        clearTimeout(timer);
      });

      try {
        const found = await fetchDependencies(wanted);
        if (isStillAsked) answer.value = found;
      } catch (error) {
        console.error("Asking who uses the entity failed", error);
        if (isStillAsked) isWithoutAnswer.value = true;
      }
    },
    { immediate: true },
  );

  return {
    users: computed(() => known.value?.usedBy ?? []),
    unread: computed(() => known.value?.unread ?? []),
    isSearching,
    isSlow: computed(() => isSearching.value && isLate.value),
    hasFailed: computed(() => isWithoutAnswer.value && known.value === null),
  };
}
