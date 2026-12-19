import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { MOVE_KIND, useMoveProgressStore } from "@/stores/moveProgressStore";
import type { Entry } from "@/types/entry";

/**
 * Why a row cannot be dragged or ticked right now: it is on its way into a folder (0.17.0, F3,
 * nothing silent), or is being given an area (0.17.1, Fund 48). Entry rows and entity rows show it as their hint.
 *
 * @returns The hint, or null while the row does not move.
 */
export function useMovingHint(): (entityId: string) => string | null {
  const { t } = useI18n();
  const moves = useMoveProgressStore();
  const lookups = useLookupsStore();

  return (entityId) => {
    if (!moves.isMoving(entityId)) return null;
    const target = moves.targetOf(entityId);
    if (moves.kindOf(entityId) === MOVE_KIND.area) {
      const name = lookups.areas.find((area) => area.areaId === target)?.name ?? "";
      return target ? t("list.movingIntoArea", { name }) : t("list.movingOutArea");
    }

    return target ? t("list.movingInto", { path: target }) : t("list.movingOut");
  };
}

/**
 * Whether an entry row is on its way and why it cannot be dragged or ticked: already shown in its
 * new folder while the move runs (`entriesStore.pendingMoves`), or waiting for its area (a run).
 */
export function useEntryMoving(entry: () => Entry): {
  isMoving: ComputedRef<boolean>;
  movingHint: ComputedRef<string | null>;
} {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const hintOf = useMovingHint();

  const isMoving = computed(
    () => entriesStore.pendingMoves.includes(entry().entityId) || hintOf(entry().entityId) !== null,
  );
  const movingHint = computed(() => {
    if (!isMoving.value) return null;
    const path = entry().categoryPath;

    return (
      hintOf(entry().entityId) ?? (path ? t("list.movingInto", { path }) : t("list.movingOut"))
    );
  });

  return { isMoving, movingHint };
}
