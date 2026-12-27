import { computed, shallowReactive } from "vue";

/**
 * Which entries are being saved right now ("Speichert …" in the save line). HA takes a moment, and
 * the user can open the next entry meanwhile: the save line of that one is about itself, so it does
 * not say it saves, and the end of the first save does not end the one of the next.
 *
 * @param shownId The entry the save line stands under; null while none is loaded.
 */
export function useSavingIds(shownId: () => string | null | undefined) {
  const ids = shallowReactive(new Set<string>());
  const isSaving = computed(() => {
    const entityId = shownId();
    return entityId ? ids.has(entityId) : false;
  });

  return {
    isSaving,
    start: (entityId: string): void => void ids.add(entityId),
    end: (entityId: string): void => void ids.delete(entityId),
  };
}
export type SavingIds = ReturnType<typeof useSavingIds>;
