import { useI18n } from "vue-i18n";

import { SCOPE_ENTITIES } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";

type UseNewGroupOptions = {
  /** Opens a row in the details, like a click. */
  select: (entityId: string) => void;
  /** The folder open in the navigation; a new group goes there. */
  currentFolder: () => string | null;
};

/**
 * Starting a group that is not in HA yet: "+ Neu → Gruppe" and "Als Gruppe zusammenfassen" (bar
 * and menu of ticked entities). A started group is opened again, never replaced.
 */
export function useNewGroup({ select, currentFolder }: UseNewGroupOptions) {
  const { t } = useI18n();
  const studio = useStudioStore();
  const lookups = useLookupsStore();
  const groupDrafts = useGroupDraftsStore();
  const toasts = useToastStore();

  function sayReopened(): void {
    const name = groupDrafts.newGroup?.name.trim() || t("group.newName");
    toasts.show({ text: t("group.reopened", { name }) });
  }

  /** "+ Neu → Gruppe": the list shows what can go into it. */
  function start(): void {
    const isReopened = groupDrafts.startNew(currentFolder());
    if (isReopened) sayReopened();
    else if (!studio.isShowingEntities) studio.selectScope(SCOPE_ENTITIES);
    select(NEW_GROUP_ID);
  }

  /**
   * "Als Gruppe zusammenfassen": a draft with the ticked entities that fit the kind of the first one
   * that fits; it says which were left out and why. Disabled entities go into no group (HA does not
   * load them) and are only named in a toast. The ticks are done with.
   */
  function startFrom(entityIds: readonly string[]): void {
    if (groupDrafts.isNewStarted) {
      sayReopened();
      select(NEW_GROUP_ID);
      return;
    }

    const disabled = new Set(lookups.disabledEntities.map((entity) => entity.entityId));
    const enabled = entityIds.filter((entityId) => !disabled.has(entityId));
    if (enabled.length < entityIds.length) toasts.show({ text: t("group.disabledLeftOut") });

    groupDrafts.startFrom({ categoryPath: currentFolder(), entityIds: enabled });
    studio.clearChecked();
    select(NEW_GROUP_ID);
  }

  return { start, startFrom };
}
