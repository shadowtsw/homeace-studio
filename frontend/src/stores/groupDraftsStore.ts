import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { NEW_GROUP_ID, type GroupKind, type GroupSettings } from "@/constants/groupHelpers";
import type { GroupView } from "@/services/groupHelpersService";
import { sameGroupSettings, type GroupMisfit } from "@/utils/groupHelpers";
import {
  addNewGroupMember,
  chooseNewGroupKind,
  emptyNewGroup,
  isNewGroupStarted,
  newGroupFrom,
  removeNewGroupMember,
  type NewGroupDraft,
} from "@/utils/newGroupDraft";
import { plainCopy } from "@/utils/plainCopy";

/**
 * Unsaved edits of a group in HA. `base` is what HA had when the edits started; `showAgain` holds
 * members taken out of a group that hides them, which HA should show again.
 */
type GroupEdit = { base: GroupSettings; value: GroupSettings; showAgain: string[] };

type KeepEditOptions = {
  entityId: string;
  saved: GroupSettings;
  value: GroupSettings;
  showAgain: string[];
};

/**
 * The group being started (not in HA yet) and unsaved edits of group helpers, kept per entry like
 * `draftsStore` keeps helper settings: the list shows the yellow dot, the browser asks before
 * closing.
 */
export const useGroupDraftsStore = defineStore("groupDrafts", () => {
  const newGroup = ref<NewGroupDraft | null>(null);
  const edits = ref<Record<string, GroupEdit>>({});
  /** The groups as last read from HA, for the delete dialog ("Mitglieder verstecken"). */
  const views = ref<Record<string, GroupView>>({});
  /** How many members a fresh copy left out, per copy; shown in its settings until left. */
  const copyNotes = ref<Record<string, number>>({});

  const isNewStarted = computed(() => isNewGroupStarted(newGroup.value));
  const unsavedIds = computed(() => {
    const ids = new Set(Object.keys(edits.value));
    if (isNewStarted.value) ids.add(NEW_GROUP_ID);
    return ids;
  });

  /**
   * "+ Neu → Gruppe": a started group is never replaced silently.
   *
   * @returns Whether a started group was opened again instead of a new one.
   */
  function startNew(categoryPath: string | null): boolean {
    if (isNewStarted.value) return true;

    newGroup.value = emptyNewGroup(categoryPath);
    return false;
  }

  /**
   * "Als Gruppe zusammenfassen": a group from ticked entities, like {@link startNew} never in place
   * of a started one.
   *
   * @returns Whether a started group was opened again instead of a new one.
   */
  function startFrom({
    categoryPath,
    entityIds,
  }: {
    categoryPath: string | null;
    entityIds: readonly string[];
  }): boolean {
    if (isNewStarted.value) return true;

    newGroup.value = newGroupFrom({ categoryPath, entityIds });
    return false;
  }

  function discardNew(): void {
    newGroup.value = null;
  }

  /** Another entry was opened: a new group nothing was put into is not kept. */
  function dropUnstarted(): void {
    if (!isNewStarted.value) newGroup.value = null;
  }

  function chooseNewKind(kind: GroupKind | null): void {
    if (newGroup.value) chooseNewGroupKind({ draft: newGroup.value, kind });
  }

  function addNewMember(entityId: string): GroupMisfit | null {
    return newGroup.value ? addNewGroupMember({ draft: newGroup.value, entityId }) : null;
  }

  function removeNewMember(entityId: string): void {
    if (newGroup.value) removeNewGroupMember({ draft: newGroup.value, entityId });
  }

  /** Keeps the edits; edited back to what HA has, nothing is left to save. */
  function keepEdit({ entityId, saved, value, showAgain }: KeepEditOptions): void {
    const rest = { ...edits.value };
    delete rest[entityId];

    if (sameGroupSettings(value, saved)) {
      edits.value = rest;
      return;
    }

    const base = edits.value[entityId]?.base ?? plainCopy(saved);
    edits.value = {
      ...rest,
      [entityId]: { base, value: plainCopy(value), showAgain: [...showAgain] },
    };
  }

  /** Saved or thrown away: nothing left to keep. */
  function dropEdit(entityId: string): void {
    const rest = { ...edits.value };
    delete rest[entityId];
    edits.value = rest;
  }

  function noteView({ entityId, view }: { entityId: string; view: GroupView }): void {
    views.value = { ...views.value, [entityId]: plainCopy(view) };
  }

  function noteCopy({ entityId, leftOut }: { entityId: string; leftOut: number }): void {
    if (leftOut > 0) copyNotes.value = { ...copyNotes.value, [entityId]: leftOut };
  }

  function forgetCopyNote(entityId: string): void {
    const rest = { ...copyNotes.value };
    delete rest[entityId];
    copyNotes.value = rest;
  }

  return {
    newGroup,
    edits,
    views,
    copyNotes,
    isNewStarted,
    unsavedIds,
    startNew,
    startFrom,
    discardNew,
    dropUnstarted,
    chooseNewKind,
    addNewMember,
    removeNewMember,
    keepEdit,
    dropEdit,
    noteView,
    noteCopy,
    forgetCopyNote,
  };
});
