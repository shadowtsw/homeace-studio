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

/**
 * Who showed the open group last; only that one may take it away again. Not reactive: `show` runs
 * inside the members' watchEffect, which must not depend on it.
 */
let shownBy: symbol | null = null;
const openGroup = ref<OpenGroup | null>(null);
/**
 * The switch "N passen nicht in die Gruppe · ausblenden" under the scope tabs, both ways while a
 * group is open (0.16.3, owner 10.12.). Null follows the setting "Bei offener Gruppe unpassende
 * Entitäten ausblenden"; a group that closes or another one that opens starts from it again.
 */
const misfitsChoice = ref<boolean | null>(null);

/** Another one owns the open group now: a closed group or the next one. */
function changeOwner(by: symbol | null): void {
  if (shownBy !== by) misfitsChoice.value = null;
  shownBy = by;
}

/**
 * The pre-filter of the list while a group is open (owner, 05.12.): rows that cannot join are pale,
 * the reason in their tooltip, the same words as the sign when dragging. The "Entitäten" tab may
 * leave them out (setting, on by default; useStudioData). Nothing is locked.
 */
export function useOpenGroup() {
  const { t } = useI18n();

  /**
   * Why this entity cannot join the open group; null when it can or no group is open. The group
   * itself is never pale (owner, 05.12.): it is the open one, not one to add (dropping it onto its
   * own members still says why not).
   */
  function misfitOf(entityId: string): GroupMisfit | null {
    const group = openGroup.value;
    if (!group || entityId === group.selfId) return null;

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
    misfitsChoice,
    misfitOf,
    misfitHint,
    show: (by: symbol, group: OpenGroup): void => {
      changeOwner(by);
      openGroup.value = group;
    },
    hide: (by: symbol): void => {
      if (shownBy !== by) return;
      changeOwner(null);
      openGroup.value = null;
    },
    /**
     * Keeps the shown group while the next one loads (clicking from group to group): the pale rows
     * go straight to the next group's state, never back to normal in between (owner, 05.12.).
     * `by` owns it from now on: its next show or hide ends the wait.
     */
    keep: (by: symbol): void => {
      if (openGroup.value) changeOwner(by);
    },
    /** The switch under the tabs: hide what cannot join, or show it pale, until the group changes. */
    setHidingMisfits: (isHiding: boolean): void => {
      if (openGroup.value) misfitsChoice.value = isHiding;
    },
  };
}
