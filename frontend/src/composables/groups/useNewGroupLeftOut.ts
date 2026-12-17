import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useLookupsStore } from "@/stores/lookupsStore";
import type { NewGroupDraft } from "@/utils/newGroupDraft";

/**
 * The note of a new group made from ticked entities ("Als Gruppe zusammenfassen"):
 * "Nicht übernommen: Tim (passt in keine Gruppe) · …"; null when nothing was left out.
 */
export function useNewGroupLeftOut(draft: () => NewGroupDraft | null) {
  const { t } = useI18n();
  const lookups = useLookupsStore();

  const nameOf = (entityId: string): string =>
    [...lookups.entities, ...lookups.disabledEntities].find(
      (entity) => entity.entityId === entityId,
    )?.name ?? entityId;

  return computed((): string | null => {
    const current = draft();
    if (!current || current.leftOut.length === 0) return null;

    const kind = current.kind ? t(`group.kinds.${current.kind}`) : "";
    const names = current.leftOut.map(({ entityId, misfit }) =>
      t("group.leftOut.one", {
        name: nameOf(entityId),
        why: t(`group.leftOut.${misfit}`, { kind }),
      }),
    );
    return t("group.leftOut.title", { names: names.join(" · ") });
  });
}
