import { useI18n } from "vue-i18n";

import { useLookupsStore } from "@/stores/lookupsStore";
import { MOVE_KIND, useMoveProgressStore } from "@/stores/moveProgressStore";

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
