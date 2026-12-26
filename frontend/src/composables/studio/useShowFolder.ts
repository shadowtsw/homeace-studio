import { nextTick, type ComputedRef, type Ref } from "vue";

import { CATEGORY_FILTER, NAV_MODE, SCOPE_ENTITIES } from "@/constants/entries";
import { useLayoutStore } from "@/stores/layoutStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";

/**
 * The folder in the detail header (entry and entity): the list shows that folder (the folder view,
 * also from "Bereiche"), the open one stays open and its row comes into view; on phones the list
 * comes up. An open entity needs the filter "Entitäten": it is switched on beside the chosen ones.
 * A row that is not in the page (group folded, behind "Weitere … anzeigen") is not scrolled to; the
 * button of the group then names the open entity (`hiddenOpenName` in `useListGroups`).
 */
export function useShowFolder({
  selectCategory,
  isDetailOpen,
  selectedEntity,
}: {
  selectCategory: (path: string) => void;
  isDetailOpen: Ref<boolean>;
  selectedEntity: ComputedRef<EntityOption | null>;
}): (path: string | null) => void {
  const studio = useStudioStore();
  const layout = useLayoutStore();

  return function showFolder(path: string | null): void {
    const entityId = studio.selectedEntityId;
    layout.navMode = NAV_MODE.folders;
    selectCategory(path ?? CATEGORY_FILTER.uncategorized);
    isDetailOpen.value = false;
    if (!entityId) return;
    const isEntity = selectedEntity.value !== null;
    if (isEntity && !studio.isShowingEntities) studio.toggleListScope(SCOPE_ENTITIES);
    // Entity rows carry no `data-entity-id`, only their context key
    const selector = isEntity
      ? `[data-ctx="${CSS.escape(contextKey({ kind: CONTEXT_KIND.entity, id: entityId }))}"]`
      : `[data-entity-id="${CSS.escape(entityId)}"]`;
    void nextTick(() => document.querySelector(selector)?.scrollIntoView({ block: "center" }));
  };
}
