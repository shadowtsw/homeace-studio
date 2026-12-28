import { computed, shallowReactive } from "vue";

import { holdId, type HeldId } from "@/utils/heldIds";

/**
 * Which entries are being saved right now ("Speichert …" in the save line). HA takes a moment, and
 * the user can open the next entry meanwhile: the save line of that one is about itself, so it does
 * not say it saves, and the end of the first save does not end the one of the next. An entry renamed
 * meanwhile is still being saved.
 *
 * @param shownId The entry the save line stands under; null while none is loaded.
 */
export function useSavingIds(shownId: () => string | null | undefined) {
  /** By the entity ID the save started with. */
  const saves = shallowReactive(new Map<string, HeldId>());
  const isSaving = computed(() => {
    const entityId = shownId();
    return entityId ? [...saves.values()].some((save) => save.now() === entityId) : false;
  });

  function end(entityId: string): void {
    saves.get(entityId)?.release();
    saves.delete(entityId);
  }

  function start(entityId: string): void {
    end(entityId);
    saves.set(entityId, holdId(entityId));
  }

  return { isSaving, start, end };
}
export type SavingIds = ReturnType<typeof useSavingIds>;
