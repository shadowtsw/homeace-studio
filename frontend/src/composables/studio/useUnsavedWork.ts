import { computed, type ComputedRef } from "vue";

import { hasUnsavedForm } from "@/composables/forms/useUnsavedForm";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";

/**
 * Whether anything in this tab is not saved yet: flows, helper settings, scenes, groups,
 * blueprint work, and what counts itself (`useUnsavedForm`): a changed theme draft and the open forms
 * under "Eigenschaften". The browser asks before such work is lost on leaving the page, and so does
 * logging out in HomeAce's own container.
 */
export function useUnsavedWork(): {
  /** Entries with unsaved edits, for the dot in the list. */
  unsavedIds: ComputedRef<Set<string>>;
  hasUnsavedWork: ComputedRef<boolean>;
} {
  const editor = useEditorStore();
  const drafts = useDraftsStore();
  const groupDrafts = useGroupDraftsStore();
  const ownBlueprints = useOwnBlueprintStore();
  const fill = useBlueprintFillStore();

  const unsavedIds = computed(
    () => new Set([...editor.unsavedIds, ...drafts.unsavedIds, ...groupDrafts.unsavedIds]),
  );

  /**
   * Blueprint work is no entry, but just as unsaved (Session 36, R36-8): a changed own blueprint, a
   * new one from "Blueprint daraus machen" not saved yet or changed since, a filling in with
   * something typed or picked.
   */
  const hasBlueprintWork = computed(() => {
    const fresh = ownBlueprints.fresh;
    return (
      ownBlueprints.dirtyKeys.size > 0 ||
      fill.isDirty ||
      (fresh !== null && (fresh.savedAs === null || ownBlueprints.isDirty(fresh)))
    );
  });

  return {
    unsavedIds,
    hasUnsavedWork: computed(
      () => unsavedIds.value.size > 0 || hasBlueprintWork.value || hasUnsavedForm.value,
    ),
  };
}
