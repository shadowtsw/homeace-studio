import { computed, type ComputedRef } from "vue";

import { CATEGORY_FILTER, CATEGORY_SEPARATOR, ENTRY_KIND, SCOPE_ALL } from "@/constants/entries";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useStudioStore } from "@/stores/studioStore";

/**
 * Whether the group that is not in HA yet shows in the open list: it sits where a helper in its
 * folder would, so the filters, the search and the picked folder decide.
 */
export function useDraftHere(isRealCategory: ComputedRef<boolean>): ComputedRef<boolean> {
  const studio = useStudioStore();
  const groupDrafts = useGroupDraftsStore();

  return computed(() => {
    const draft = groupDrafts.newGroup;
    if (!draft) return false;
    if (!studio.scopes.some((scope) => scope === SCOPE_ALL || scope === ENTRY_KIND.helper))
      return false;
    const search = studio.search.trim().toLowerCase();
    if (search && !draft.name.toLowerCase().includes(search)) return false;

    const folder = draft.categoryPath.trim();
    if (studio.category === CATEGORY_FILTER.all) return true;
    if (studio.category === CATEGORY_FILTER.uncategorized) return folder === "";
    if (!isRealCategory.value) return false;
    return folder === studio.category || folder.startsWith(studio.category + CATEGORY_SEPARATOR);
  });
}
