import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import { usePreference } from "@/composables/usePreference";
import { CATEGORY_FILTER, SCOPE_ALL, type ListScope } from "@/constants/entries";
import { PREFERENCES } from "@/constants/preferences";
import { useEntriesStore } from "@/stores/entriesStore";
import type { ListChanges, Listed } from "@/utils/entries/listChanges";
import { showsEntities, toggleScope, validScopes } from "@/utils/entries/listScopes";
import { followedIds } from "@/utils/entries/selection";

/** What the user is looking at: tree selection, filters, search, the open entry and ticked rows. */
export const useStudioStore = defineStore("studio", () => {
  const category = ref<string>(CATEGORY_FILTER.all);
  /** The chosen filters; kept on this device, so the list looks the same after reloading. */
  const storedScopes = usePreference<ListScope[]>({
    preference: PREFERENCES.listScopes,
    defaultValue: [SCOPE_ALL],
  });
  const scopes = computed<ListScope[]>(() => validScopes(storedScopes.value));
  const isShowingEntities = computed(() => showsEntities(scopes.value));
  /** "Deaktivierte ausblenden": off at first, then it follows the user like hideGroupMisfits. */
  const isHidingDisabled = usePreference<boolean>({
    preference: PREFERENCES.hideDisabledEntities,
    defaultValue: false,
  });
  const search = ref("");
  const selectedEntityId = ref<string | null>(null);
  /** Rows ticked for moving several entries at once. */
  const checkedIds = ref<ReadonlySet<string>>(new Set());
  /** Plain entities ticked for moving several into a folder; never together with ticked entries. */
  const checkedEntityIds = ref<ReadonlySet<string>>(new Set());
  /**
   * An entry being renamed in place: in its list row or in the detail title. `draft` is the name
   * typed and confirmed, kept while it is saved (`isSaving`) and after a failed save, so the field
   * stays open with it (0.17.3, Session 146 point 2).
   */
  const renaming = ref<RenameInPlace | null>(null);

  function startRename({ entityId, place }: Pick<RenameInPlace, "entityId" | "place">): void {
    const entry = useEntriesStore().entries.find((item) => item.entityId === entityId);
    renaming.value = { entityId, registryId: entry?.registryId, place };
  }

  /** The typed name of the entry being renamed goes to HA (`isSaving`) or was refused there. */
  function keepRename({
    entityId,
    draft,
    isSaving,
  }: Omit<RenameInPlace, "place" | "registryId">): void {
    if (renaming.value?.entityId !== entityId) return;
    renaming.value = { ...renaming.value, draft, isSaving };
  }

  function stopRename(): void {
    renaming.value = null;
  }

  /** A plain click: only this filter. */
  function selectScope(scope: ListScope): void {
    storedScopes.value = [scope];
  }

  /** Several filters at once, e.g. what "Überall suchen" widens to. */
  function setScopes(next: readonly ListScope[]): void {
    storedScopes.value = validScopes(next);
  }

  /** Strg/⌘+Klick or the filter's menu: add or remove it. */
  function toggleListScope(scope: ListScope): void {
    storedScopes.value = toggleScope({ scopes: scopes.value, scope });
  }

  function selectCategory(path: string): void {
    category.value = path;
  }

  function selectEntry(entityId: string | null): void {
    selectedEntityId.value = entityId;
  }

  /**
   * Ticks or unticks entries. Ticking clears ticked entities, so the selection bar always fits.
   *
   * @returns Whether ticked entities were cleared for it.
   */
  function setChecked({
    entityIds,
    isChecked,
  }: {
    entityIds: readonly string[];
    isChecked: boolean;
  }): boolean {
    checkedIds.value = withChecked({ ids: checkedIds.value, changed: entityIds, isChecked });

    const clearsOther = isChecked && checkedEntityIds.value.size > 0;
    if (clearsOther) checkedEntityIds.value = new Set();
    return clearsOther;
  }

  /**
   * Ticks or unticks plain entities. Ticking clears ticked entries.
   *
   * @returns Whether ticked entries were cleared for it.
   */
  function setEntityChecked({
    entityIds,
    isChecked,
  }: {
    entityIds: readonly string[];
    isChecked: boolean;
  }): boolean {
    checkedEntityIds.value = withChecked({
      ids: checkedEntityIds.value,
      changed: entityIds,
      isChecked,
    });

    const clearsOther = isChecked && checkedIds.value.size > 0;
    if (clearsOther) checkedIds.value = new Set();
    return clearsOther;
  }

  /**
   * A fresh list: a tick stays with its entry, also under a new entity ID, and goes when the entry is
   * gone. Else it would sit at whoever has the ID now, and the next action would hit that one (Fund 135).
   */
  function followChecked(changes: ListChanges<Listed>): void {
    checkedIds.value = followedIds(checkedIds.value, changes);
  }

  /** The same for ticked plain entities. */
  function followCheckedEntities(changes: ListChanges<Listed>): void {
    checkedEntityIds.value = followedIds(checkedEntityIds.value, changes);
  }

  function clearChecked(): void {
    if (checkedIds.value.size > 0) checkedIds.value = new Set();
    if (checkedEntityIds.value.size > 0) checkedEntityIds.value = new Set();
  }

  // Ticked rows belong to what is on screen; another folder or filter starts fresh.
  watch([category, scopes], clearChecked);

  return {
    category,
    scopes,
    isShowingEntities,
    isHidingDisabled,
    selectScope,
    setScopes,
    toggleListScope,
    search,
    selectedEntityId,
    checkedIds,
    checkedEntityIds,
    renaming,
    startRename,
    keepRename,
    stopRename,
    selectCategory,
    selectEntry,
    setChecked,
    setEntityChecked,
    followChecked,
    followCheckedEntities,
    clearChecked,
  };
});

type RenameInPlace = {
  entityId: string;
  /** HA's own ID of the entry the field was opened for. */
  registryId?: string;
  place: "list" | "title";
  draft?: string;
  isSaving?: boolean;
};

type CheckChange = { ids: ReadonlySet<string>; changed: readonly string[]; isChecked: boolean };

/** A new set with the changed IDs ticked or unticked. */
function withChecked(change: CheckChange): ReadonlySet<string> {
  const next = new Set(change.ids);

  for (const id of change.changed) {
    if (change.isChecked) next.add(id);
    else next.delete(id);
  }

  return next;
}
