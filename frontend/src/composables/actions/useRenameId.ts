import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { isRefusedBeforeRename, renameEntity } from "@/services/renameService";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { RenameTarget } from "@/types/entry";
import { renameToasts } from "@/utils/entries/renameToasts";

import {
  failedRename,
  forgetFailedRename,
  noteFailedRename,
  renameAnswered,
  renameAsked,
  type FailedRename,
} from "./useFailedRenames";

type RenameIdOptions = {
  target: RenameTarget;
  newEntityId: string;
  withReferences: boolean;
  /** The request failed, but a list shows that HA renamed (at once or with a later reload). */
  onRenamed?: () => void;
};

/**
 * What HomeAce is renaming right now, by the old ID. In a big home the lists drop the old ID (live
 * update) seconds before HA's answer is here; until then the open details wait for the new ID.
 */
const renaming = new Map<string, FailedRename>();
export const isRenamingId = (entityId: string): boolean => renaming.has(entityId);

/**
 * A list showed the new ID, and edits and tabs have moved (`useGoneEntries`). The end of the request
 * must not move them once more: the edits under the new ID would count as another entry's.
 */
export function noteFollowed(entityId: string): void {
  const attempt = renaming.get(entityId);
  if (attempt) attempt.isFollowed = true;
}

/**
 * "Entity-ID ändern" (part of `useEntryActions`): the entry or plain entity gets its new ID, the open
 * one and every list follow it, and unsaved edits go along (Fund 106). With "Verweise" other entries'
 * unsaved edits name the new ID too (Frage 3).
 *
 * A request that fails may still have renamed in HA (the answer got lost, the page gave up after
 * 60 s, the backend failed after the registry had the new ID). The list is read again and the
 * rename is kept as failed (`useFailedRenames`): `useGoneEntries` carries the edits over to the new
 * ID when a list shows it, now or with a later reload, instead of dropping them. Not so when the
 * backend refused the new ID before it asked HA: nothing happened then, and nothing is kept. An
 * earlier failed try stays kept until one works: HA may have done that one.
 *
 * @returns `renameId`, which throws what failed (the caller's toast says it), unless HA renamed
 *   all the same: that is said by its own toast, and "try again" would be wrong.
 */
export function useRenameId() {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const studio = useStudioStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();
  const detailTabs = useDetailTabsStore();

  const { listedAt, isHandedOn } = useKnownEntries();

  async function renameId({
    target,
    newEntityId,
    withReferences,
    onRenamed,
  }: RenameIdOptions): Promise<void> {
    const { entityId, name } = target;
    // Of the entry the dialog was opened for: the list may have another one under the ID by now
    const registryId = target.registryId ?? listedAt(entityId)?.registryId;
    const attempt: FailedRename = {
      entityId,
      name,
      registryId,
      newEntityId,
      withReferences,
      wasTaken: listedAt(newEntityId) !== undefined,
      onRenamed,
    };
    // An entry is in the list of entries, a plain entity only in the entity list
    const isEntry = entriesStore.entries.some((entry) => entry.entityId === entityId);

    // The old ID leaves the list: no "gibt es nicht mehr", the new ID opens instead
    renaming.set(entityId, attempt);
    const rename = entriesStore.removing({
      entityId,
      removal: { reason: "rename" },
      work: async () => {
        // Until the answer is here, earlier failed tries for this ID are not judged by the lists
        renameAsked(entityId);
        const renamed = await renameEntity({ entityId, registryId, newEntityId, withReferences })
          .finally(() => renameAnswered(entityId))
          .catch(async (error: unknown) => {
            // The new ID was refused before HA was asked: the old ID is what it was, and a new
            // ID seen later is another entity's (counter-review of Session 195, Fund 1)
            if (isRefusedBeforeRename(error)) throw error;
            // Still under the marks: the list that knows the entity is read again, quietly
            noteFailedRename(attempt);
            await (isEntry ? entriesStore.refresh() : lookups.loadEntities(true));
            throw error;
          });
        // It worked: what became of earlier tries is no question any more
        forgetFailedRename(entityId);
        const move = { from: entityId, to: renamed.entityId };
        // Other entries' unsaved edits name the new ID like HA's saved flows now (Frage 3)
        if (withReferences) entryDrafts.renameId(move);
        // The list lets unsaved edits and the tab go along, with whatever else happened in HA
        // (`useGoneEntries`). Nothing is saved in HA (Fund 106)
        await entriesStore.load();
        // It did not come: it shows the new ID all the same, so they go along now and only once
        entriesStore.showNewId({ ...move, registryId });
        // A plain entity's go here. The old ID may be another one's by now: what is there is not
        // theirs then
        if (!attempt.isFollowed && !isHandedOn({ entityId, registryId })) {
          entryDrafts.move([move]);
          detailTabs.move([move]);
        }
        return renamed;
      },
    });
    const result = await rename
      .finally(() => renaming.delete(entityId))
      .catch((error: unknown) => {
        // After the marks are gone: who looks now sees the lists as they are
        failedRename.value = attempt;
        if (attempt.outcome !== "renamed") throw error;
        console.error("The rename failed after Home Assistant had renamed", error);
        return null;
      });
    // Carried over to the new ID and said already (`useFailedRenames`)
    if (!result) return;
    // A plain entity is only in the entity list (its row, its details)
    void lookups.loadEntities(true);
    if (!isHandedOn({ entityId, registryId })) {
      if (studio.selectedEntityId === entityId) studio.selectEntry(result.entityId);
      // Its old row was still in the list while that was read again: a click there opened a tab
      detailTabs.dropGone([entityId]);
    }

    // The new ID, and who still names the old one and why, by name
    for (const toast of renameToasts(result)) toasts.show(toast);
  }

  return { renameId };
}
