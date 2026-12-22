import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import type { EntityIdMove } from "@/utils/drafts";

type EntryDrafts = {
  /** Whether the entry has unsaved edits anywhere: flow, settings, scene, group, blueprint values. */
  hasUnsaved: (entityId: string) => boolean;
  /** The entry is gone: none of its edits has anywhere to go. */
  drop: (entityId: string) => void;
  /** The entry has a new entity ID: every edit goes along and stays unsaved (Fund 106). */
  move: (move: EntityIdMove) => void;
  /**
   * The entry was duplicated "Mit Änderungen" (owner 22.12.): the copy (`to`) gets every edit as
   * its own unsaved work, the original keeps them. Nothing is saved in HA.
   *
   * @throws ApiError when the copy of a flow cannot be read; its other edits are copied already.
   */
  copy: (copy: EntityIdMove) => Promise<void>;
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

  return {
    hasUnsaved: (entityId) =>
      editorStore.unsavedIds.has(entityId) ||
      drafts.unsavedIds.has(entityId) ||
      groupDrafts.unsavedIds.has(entityId),
    drop: (entityId) => {
      editorStore.dropDraft(entityId);
      drafts.dropEntry(entityId);
      groupDrafts.dropEdit(entityId);
    },
    move: (move) => {
      editorStore.moveDraft(move);
      drafts.moveEntry(move);
      groupDrafts.moveEdit(move);
    },
    copy: async (copy) => {
      drafts.copyEntry(copy);
      groupDrafts.copyEdit(copy);
      await editorStore.copyDraft(copy);
    },
    followName: ({ entityId, name }) => {
      // A blank name gives HA's default back and leaves the alias as it is
      if (name.trim()) editorStore.renamed({ entityId, name: name.trim() });
    },
  };
}
