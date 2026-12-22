import { useI18n } from "vue-i18n";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { renameEntity } from "@/services/renameService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { RenameTarget } from "@/types/entry";

type RenameIdOptions = {
  target: RenameTarget;
  newEntityId: string;
  withReferences: boolean;
};

/**
 * "Entity-ID ändern" (part of `useEntryActions`): the entry or plain entity gets its new ID, the open
 * one and every list follow it, and unsaved edits go along (Fund 106). With "Verweise" other entries'
 * unsaved edits name the new ID too (Frage 3).
 *
 * @returns `renameId`, which throws what HA refused (the caller's toast says it).
 */
export function useRenameId() {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const studio = useStudioStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();

  async function renameId({ target, newEntityId, withReferences }: RenameIdOptions): Promise<void> {
    // The old ID leaves the list: no "gibt es nicht mehr", the new ID opens instead
    const result = await entriesStore.removing({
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
    // A plain entity is only in the entity list (its row, its details)
    void lookups.loadEntities(true);
    if (studio.selectedEntityId === target.entityId) studio.selectEntry(result.entityId);

    const places = result.updated.reduce((sum, item) => sum + item.count, 0);
    toasts.show({
      text:
        places > 0
          ? t("renameId.doneWith", { id: result.entityId, count: places }, places)
          : t("renameId.done", { id: result.entityId }),
    });
    if (result.skipped.length > 0) {
      toasts.show({
        text: t("renameId.skipped", { count: result.skipped.length }, result.skipped.length),
        tone: "error",
      });
    }
  }

  return { renameId };
}
