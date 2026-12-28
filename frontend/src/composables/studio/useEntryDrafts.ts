import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import type { EntityIdMove } from "@/utils/drafts";
import { dropHeldId, moveHeldIds } from "@/utils/heldIds";

type EntryDrafts = {
  /** Whether the entry has unsaved edits anywhere: flow, settings, scene, group, blueprint values. */
  hasUnsaved: (entityId: string) => boolean;
  /**
   * The entry is gone: none of its edits has anywhere to go, and an answer still on its way is
   * nobody's (a new entry may have the ID).
   */
  drop: (entityId: string) => void;
  /**
   * Entries have new entity IDs: every edit goes along and stays unsaved (Fund 106). All at once, so
   * an ID handed on or swapped never brings edits to another entry (Fund 132). The edits of an entry
   * that is gone are dropped before: one of these may have its ID now. A save on its way to HA
   * follows, too (`holdId`), and so does "Wert eintragen …" of a blueprint's newer version.
   */
  move: (moves: readonly EntityIdMove[]) => void;
  /**
   * The entry was duplicated "Mit Änderungen" (owner 22.12.): the copy (`to`) gets every edit as
   * its own unsaved work, the original keeps them. Nothing is saved in HA.
   *
   * @throws ApiError when the copy of a flow cannot be read; its other edits are copied already.
   */
  copy: (copy: EntityIdMove) => Promise<void>;
  /**
   * Another entry got a new entity ID with "Verweise" (Frage 3): the edits of flows, groups and
   * blueprint values name the new one, as the backend rewrote what HA has saved; they stay unsaved.
   */
  renameId: (move: EntityIdMove) => void;
  /** How often other entries' unsaved edits name this entity ID, per entry (for the dialog). */
  idCounts: (entityId: string) => Record<string, number>;
  /**
   * The entry was renamed: a flow's edits go on from the name HomeAce wrote as its alias (Fund
   * 104). Helper and scene edits hold no name.
   */
  followName: (options: { entityId: string; name: string }) => void;
};

/**
 * The unsaved edits of one entry over all the stores that keep them (flow editor, helper and scene
 * settings, template helpers, blueprint values, groups), so a way that drops, moves or copies them
 * cannot forget one.
 */
export function useEntryDrafts(): EntryDrafts {
  const editorStore = useEditorStore();
  const drafts = useDraftsStore();
  const groupDrafts = useGroupDraftsStore();
  const loadOrder = useLoadOrderStore();
  const versions = useBlueprintVersionsStore();

  return {
    hasUnsaved: (entityId) =>
      editorStore.unsavedIds.has(entityId) ||
      drafts.unsavedIds.has(entityId) ||
      groupDrafts.unsavedIds.has(entityId),
    drop: (entityId) => {
      dropHeldId(entityId);
      editorStore.dropDraft(entityId);
      drafts.dropEntry(entityId);
      groupDrafts.dropEdit(entityId);
      if (versions.fillingFor(entityId)) versions.stopFilling();
    },
    move: (moves) => {
      moveHeldIds(moves);
      loadOrder.move(moves);
      editorStore.moveDrafts(moves);
      drafts.moveEntries(moves);
      groupDrafts.moveEdits(moves);
      versions.moveFilling(moves);
    },
    copy: async (copy) => {
      drafts.copyEntry(copy);
      groupDrafts.copyEdit(copy);
      await editorStore.copyDraft(copy);
    },
    renameId: (move) => {
      editorStore.renameIdInDrafts(move);
      drafts.renameIdInValues(move);
      groupDrafts.renameIdInEdits(move);
    },
    idCounts: (entityId) => {
      const counts: Record<string, number> = {};
      for (const kept of [
        editorStore.draftIdCounts(entityId),
        drafts.valueIdCounts(entityId),
        groupDrafts.editIdCounts(entityId),
      ]) {
        for (const [id, count] of Object.entries(kept)) counts[id] = (counts[id] ?? 0) + count;
      }
      return counts;
    },
    followName: ({ entityId, name }) => {
      // A blank name gives HA's default back and leaves the alias as it is
      if (name.trim()) editorStore.renamed({ entityId, name: name.trim() });
    },
  };
}
