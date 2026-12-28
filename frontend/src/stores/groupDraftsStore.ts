import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { NEW_GROUP_ID, type GroupKind, type GroupSettings } from "@/constants/groupHelpers";
import type { GroupView } from "@/services/groupHelpersService";
import {
  copyIn,
  dropFrom,
  idCountsIn,
  moveIn,
  renameIdIn,
  sendDraft,
  type Draft,
  type EntityIdMove,
  type SentDraft,
} from "@/utils/drafts";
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

import { useLookupsStore } from "./lookupsStore";

/**
 * Unsaved edits of a group in HA. `base` is what HA had when the edits started; `showAgain` holds
 * members taken out of a group that hides them, which HA should show again.
 */
type GroupEdit = Draft<GroupSettings> & { showAgain: string[] };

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
  const lookups = useLookupsStore();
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
    const kept = edits.value[entityId];

    if (!kept?.isSending && sameGroupSettings(value, saved)) {
      dropEdit(entityId);
      return;
    }

    const base = kept?.base ?? plainCopy(saved);
    edits.value = {
      ...edits.value,
      [entityId]: { ...kept, base, value: plainCopy(value), showAgain: [...showAgain] },
    };
  }

  /** Thrown away: nothing left to keep. */
  function dropEdit(entityId: string): void {
    edits.value = dropFrom(edits.value, entityId);
  }

  /** Groups have new entity IDs: their edits go along (Fund 106), all at once. */
  function moveEdits(moves: readonly EntityIdMove[]): void {
    edits.value = moveIn(edits.value, moves);
    views.value = moveIn(views.value, moves);
    copyNotes.value = moveIn(copyNotes.value, moves);
  }

  /**
   * The group was duplicated with its edits (owner 22.12.). The copy leaves out members HA does not
   * have (`GroupHelpersService.copy`), so its edits do too. Members to show again stay with the
   * original: they are still in it, and it hides them.
   */
  function copyEdit(copy: EntityIdMove): void {
    const missing = views.value[copy.from]?.missing ?? [];
    const kept = (settings: GroupSettings): GroupSettings => ({
      ...settings,
      members: settings.members.filter((member) => !missing.includes(member)),
    });
    edits.value = copyIn(edits.value, copy, (edit) => ({
      ...edit,
      base: kept(edit.base),
      value: kept(edit.value),
      showAgain: [],
    }));
  }

  /**
   * A member got a new entity ID with "Verweise" (Frage 3): the edits name the new one, like the
   * backend rewrote the group helpers in HA, members to show again too.
   */
  function renameIdInEdits(move: EntityIdMove): void {
    edits.value = renameIdIn(edits.value, move);
  }

  /**
   * The edits go to HA, with the members it shows `again`: what is edited until it answers stays
   * (`sendDraft`). Once HA has them, the entity list is read again: what a group counts as in a
   * blueprint (the device classes of its members) comes with it, and nothing else brings it while
   * no blueprint values are open (0.17.3).
   */
  function sendEdit({
    entityId,
    again,
  }: {
    entityId: string;
    again: readonly string[];
  }): SentDraft<GroupSettings> {
    const sending = sendDraft({ drafts: edits, entityId, isSame: sameGroupSettings });

    return {
      ...sending,
      saved: (saved) => {
        const isEditedOn = sending.saved(saved);
        const id = sending.entityId();
        const kept = id ? edits.value[id] : undefined;
        if (kept) kept.showAgain = kept.showAgain.filter((id) => !again.includes(id));
        void lookups.loadEntities(true);
        return isEditedOn;
      },
    };
  }

  function noteView({ entityId, view }: { entityId: string; view: GroupView }): void {
    views.value = { ...views.value, [entityId]: plainCopy(view) };
  }

  function noteCopy({ entityId, leftOut }: { entityId: string; leftOut: number }): void {
    if (leftOut > 0) copyNotes.value = { ...copyNotes.value, [entityId]: leftOut };
  }

  function forgetCopyNote(entityId: string): void {
    copyNotes.value = dropFrom(copyNotes.value, entityId);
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
    moveEdits,
    copyEdit,
    renameIdInEdits,
    editIdCounts: (entityId: string) => idCountsIn(edits.value, entityId),
    sendEdit,
    noteView,
    noteCopy,
    forgetCopyNote,
  };
});
