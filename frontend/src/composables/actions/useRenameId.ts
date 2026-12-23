import { shallowRef } from "vue";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { renameEntity } from "@/services/renameService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { RenameTarget } from "@/types/entry";
import { renameToasts } from "@/utils/entries/renameToasts";

type RenameIdOptions = {
  target: RenameTarget;
  newEntityId: string;
  withReferences: boolean;
};

/**
 * Old IDs HomeAce is renaming right now. In a big home the lists drop the old ID (live update)
 * seconds before HA's answer is here; until then the open details wait for the new ID.
 */
const renaming = new Set<string>();
export const isRenamingId = (entityId: string): boolean => renaming.has(entityId);

/**
 * The rename that failed last. HA may have renamed before the request failed (the answer got lost,
 * the page gave up after 60 s): the lists dropped the old ID while the marks held "gone" back, and
 * no watcher fires for it again. `useGoneEntries` looks once more when this changes.
 */
export const failedRename = shallowRef<RenameTarget | null>(null);

/**
 * "Entity-ID ändern" (part of `useEntryActions`): the entry or plain entity gets its new ID, the open
 * one and every list follow it, and unsaved edits go along (Fund 106). With "Verweise" other entries'
 * unsaved edits name the new ID too (Frage 3).
 *
 * @returns `renameId`, which throws what HA refused (the caller's toast says it).
 */
export function useRenameId() {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const studio = useStudioStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();

  async function renameId({ target, newEntityId, withReferences }: RenameIdOptions): Promise<void> {
    // The old ID leaves the list: no "gibt es nicht mehr", the new ID opens instead
    renaming.add(target.entityId);
    const rename = entriesStore.removing({
      entityId: target.entityId,
      removal: { reason: "rename" },
      work: async () => {
        const renamed = await renameEntity({
          entityId: target.entityId,
          newEntityId,
          withReferences,
        });
        const move = { from: target.entityId, to: renamed.entityId };
        // Other entries' unsaved edits name the new ID like HA's saved flows now (Frage 3)
        if (withReferences) entryDrafts.renameId(move);
        // Unsaved edits go along and stay unsaved; nothing is saved in HA (Fund 106)
        entryDrafts.move(move);
        await entriesStore.load();
        return renamed;
      },
    });
    const result = await rename
      .finally(() => renaming.delete(target.entityId))
      .catch((error: unknown) => {
        // After the marks are gone: who looks now sees the lists as they are
        failedRename.value = { entityId: target.entityId, name: target.name };
        throw error;
      });
    // A plain entity is only in the entity list (its row, its details)
    void lookups.loadEntities(true);
    if (studio.selectedEntityId === target.entityId) studio.selectEntry(result.entityId);

    // The new ID, and who still names the old one and why, by name
    for (const toast of renameToasts(result)) toasts.show(toast);
  }

  return { renameId };
}
