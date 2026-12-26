import { computed, watch, type ComputedRef } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { ownFlowId } from "@/utils/blueprints/ownFlowId";

/** What ends when the detail column shows another page: an entry, a blueprint, a filling in … */
export function useDetailLeaving({ entry }: { entry: ComputedRef<Entry | null> }): void {
  const studio = useStudioStore();
  const drafts = useDraftsStore();
  const groupDrafts = useGroupDraftsStore();
  const folds = useFlowFoldsStore();
  const fillStore = useBlueprintFillStore();
  const own = useOwnBlueprintStore();
  const importStore = useBlueprintImportStore();
  const blueprints = useBlueprintsStore();

  /**
   * The open page, in the order `StudioDetail` shows them. Its tabs, and the navigation while it
   * stays open (it narrows the list of a filling in), do not change it.
   */
  const page = computed((): string | null => {
    if (fillStore.fill) return `fill:${blueprintKey(fillStore.fill.target)}`;
    if (own.fresh) return ownFlowId(own.fresh);
    if (studio.selectedEntityId) return studio.selectedEntityId;
    if (studio.category !== CATEGORY_FILTER.blueprints) return null;
    if (importStore.isOpen) return "import";
    return blueprints.selected ? blueprintKey(blueprints.selected) : null;
  });
  // What the app opened in a flow stays open until here (0.17.1, Fund 46)
  watch(page, () => folds.endView());

  // "Alles rückgängig" of a scene only reaches back while that scene stays open.
  watch(
    () => entry.value?.entityId,
    (entityId) => drafts.forgetUndo(entityId),
    { immediate: true },
  );

  // A new group nothing was put into is not kept once something else is opened.
  watch(
    () => studio.selectedEntityId,
    (entityId) => {
      if (entityId !== NEW_GROUP_ID) groupDrafts.dropUnstarted();
    },
  );
}
