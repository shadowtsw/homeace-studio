import { useI18n } from "vue-i18n";

import { useMoveProgressStore } from "@/stores/moveProgressStore";

/**
 * Why a row cannot be dragged or ticked right now: it is on its way into a folder (0.17.0, F3,
 * nothing silent). Entry rows and entity rows show it as their hint.
 *
 * @returns The hint, or null while the row does not move.
 */
export function useMovingHint(): (entityId: string) => string | null {
  const { t } = useI18n();
  const moves = useMoveProgressStore();

  return (entityId) => {
    if (!moves.isMoving(entityId)) return null;
    const target = moves.targetOf(entityId);

    return target ? t("list.movingInto", { path: target }) : t("list.movingOut");
  };
}
