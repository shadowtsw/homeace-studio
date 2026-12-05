import { ref } from "vue";
import { useI18n } from "vue-i18n";

import type { GroupKind } from "@/constants/groupHelpers";
import { groupMisfit, type GroupMisfit } from "@/utils/groupHelpers";

/** The group whose members are open next to the list: a new group's draft or a group helper's settings. */
export type OpenGroup = {
  /** Null while a new group has no member yet: the first one decides. */
  kind: GroupKind | null;
  members: readonly string[];
  /** The group's own entity ID; null for a group not in HA yet. */
  selfId: string | null;
};

/** Who showed the open group last; only that one may take it away again. */
const shownBy = ref<symbol | null>(null);
const openGroup = ref<OpenGroup | null>(null);

/**
 * The pre-filter of the list while a group is open (owner, 05.12.): rows that cannot join are pale,
 * the reason in their tooltip, the same words as the sign when dragging. Nothing is hidden or locked.
 */
export function useOpenGroup() {
  const { t } = useI18n();

  /** Why this entity cannot join the open group; null when it can or no group is open. */
  function misfitOf(entityId: string): GroupMisfit | null {
    const group = openGroup.value;
    if (!group) return null;

    return groupMisfit({ entityId, ...group });
  }

  /** The tooltip of a pale row: the sign's words ("Passt nicht zu einer Leuchten-Gruppe"). */
  function misfitHint(entityId: string): string | null {
    const misfit = misfitOf(entityId);
    if (!misfit) return null;

    const kind = openGroup.value?.kind;
    return t(`group.drop.${misfit}`, { kind: kind ? t(`group.kinds.${kind}`) : "" });
  }

  return {
    openGroup,
    misfitOf,
    misfitHint,
    show: (by: symbol, group: OpenGroup): void => {
      shownBy.value = by;
      openGroup.value = group;
    },
    hide: (by: symbol): void => {
      if (shownBy.value !== by) return;
      shownBy.value = null;
      openGroup.value = null;
    },
  };
}
