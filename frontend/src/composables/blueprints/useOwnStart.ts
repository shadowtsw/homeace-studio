import { computed, ref } from "vue";

import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";

/** The automation or script "Blueprint daraus machen" waits for while the question is open. */
const waiting = ref<string | null>(null);

/**
 * "Blueprint daraus machen" from the context menu while the page already holds a new blueprint
 * not saved yet (review 16.12., finding 3): it asks first with the page's own question ("Neue
 * Blueprint verwerfen?", like its "←"), and starts the next one only on "Verwerfen". Saved, the page
 * is left like "Fertig" does; what was changed in it since waits at the blueprint. Shared: the
 * context menu asks, `OwnStartDialog` shows the question.
 */
export function useOwnStart() {
  const own = useOwnBlueprintStore();

  /** The kind of the page the question is about; null while no question is open. */
  const asking = computed(() =>
    waiting.value !== null && own.fresh !== null ? own.fresh.from.domain : null,
  );

  function start(entityId: string): void {
    const isOnlyHere = own.fresh !== null && !own.fresh.savedAs && !own.fresh.target;
    if (isOnlyHere) {
      waiting.value = entityId;
      return;
    }
    void own.startFromEntry(entityId);
  }

  function confirm(): void {
    const entityId = waiting.value;
    waiting.value = null;
    // The next one takes the page once it is made; failing, the toast says why and this one stays
    if (entityId !== null) void own.startFromEntry(entityId);
  }

  function cancel(): void {
    waiting.value = null;
  }

  return { asking, start, confirm, cancel };
}
