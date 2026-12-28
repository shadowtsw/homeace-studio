import { computed, ref, shallowRef } from "vue";

import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import { isPassing } from "@/services/api";
import { useLoadOrderStore } from "@/stores/loadOrderStore";

/**
 * Loads what HA has for the open entry of a settings form (scene, helper, template, group, values of
 * a blueprint). Only the answer for the entry still open counts; what failed because HA was away or
 * starting loads again by itself, quietly (`useLoadAgain`).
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
  const isLoading = ref(false);
  const loadError = shallowRef<unknown>(null);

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
      await show(answer, asked);
    } catch (error) {
      if (asked !== entityId()) return;
      loadError.value = error;
      onFailed?.();
    } finally {
      // The next entry is still loading then: ended here, it would show this one's values
      if (asked === entityId()) isLoading.value = false;
    }
  }

  useLoadAgain({
    isFailed: () => isPassing(loadError.value),
    load: () => read({ isQuiet: true }),
  });

  return {
    isLoading,
    loadError,
    hasError: computed(() => loadError.value !== null),
    load: () => read({ isQuiet: false }),
  };
}
