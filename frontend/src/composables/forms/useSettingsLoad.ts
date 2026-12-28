import { computed, ref, shallowRef } from "vue";

import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import { isPassing } from "@/services/api";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { LIST_STATE } from "@/utils/live/haList";

/**
 * Loads what HA has for the open entry of a settings form (scene, helper, template, group, values of
 * a blueprint). Only the answer for the entry still open counts; what failed because HA was away or
 * starting loads again by itself, quietly (`useLoadAgain`). So does an answer from a starting HA,
 * once it is done: a lamp that was not there yet has only its entity ID for a name.
 */
export function useSettingsLoad<T>({
  entityId,
  fetch,
  show,
  onFailed,
}: {
  /** The open entry. */
  entityId: () => string;
  fetch: (entityId: string) => Promise<T>;
  /** Puts the answer into the form, with the edits kept in the store. */
  show: (answer: T, entityId: string) => void | Promise<void>;
  onFailed?: () => void;
}) {
  const loadOrder = useLoadOrderStore();
  const entriesStore = useEntriesStore();
  const isStarting = (): boolean => entriesStore.listState === LIST_STATE.starting;
  const isLoading = ref(false);
  const loadError = shallowRef<unknown>(null);
  /** The answer shown came while HA was starting. */
  const isEarly = ref(false);

  async function read({ isQuiet }: { isQuiet: boolean }): Promise<void> {
    const asked = entityId();
    if (!isQuiet) {
      isLoading.value = true;
      loadError.value = null;
    }

    try {
      // Waits for a save of this entry that still runs: HA has the old state until it ends
      const answer = await loadOrder.load({ entityId: asked, fetch: () => fetch(asked) });
      // Another entry may have been opened meanwhile
      if (asked !== entityId()) return;
      loadError.value = null;
      isEarly.value = isStarting();
      await show(answer, asked);
    } catch (error) {
      if (asked !== entityId()) return;
      loadError.value = error;
      isEarly.value = false;
      onFailed?.();
    } finally {
      // The next entry is still loading then: ended here, it would show this one's values
      if (asked === entityId()) isLoading.value = false;
    }
  }

  useLoadAgain({
    isFailed: () => isPassing(loadError.value) || (isEarly.value && !isStarting()),
    load: () => read({ isQuiet: true }),
  });

  return {
    isLoading,
    loadError,
    hasError: computed(() => loadError.value !== null),
    load: () => read({ isQuiet: false }),
  };
}
