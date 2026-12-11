import { watch } from "vue";
import { useI18n } from "vue-i18n";

import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

type UseGoneEntriesOptions = {
  /** Closes the detail layer on phones; the list stays where it was. */
  closeDetail: () => void;
};

/**
 * Entries that leave the list: deleted here, deleted in HA, or given a new entity ID. The open one
 * closes its details (the list stays where it was) instead of showing a gone entity whose
 * properties fail; the switch of a deleted "Schalter als …" opens in its place. Gone without
 * HomeAce, it says so, and edits not saved yet are dropped (nowhere left to save them). The entity
 * list in the browser reloads once, so no gone entity stays behind in "Entitäten". An open plain
 * entity HA no longer has closes the same way (owner 11.12.).
 *
 * The watcher runs in sync with the list: an entity-ID rename sets the new ID only after its reload,
 * and must find the old one still marked as its own.
 */
export function useGoneEntries({ closeDetail }: UseGoneEntriesOptions): void {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const studio = useStudioStore();
  const lookups = useLookupsStore();
  const toasts = useToastStore();
  const editorStore = useEditorStore();
  const drafts = useDraftsStore();
  const groupDrafts = useGroupDraftsStore();
  const entityDetail = useEntityDetailStore();

  function hasUnsaved(entityId: string): boolean {
    return (
      editorStore.unsavedIds.has(entityId) ||
      drafts.unsavedIds.has(entityId) ||
      groupDrafts.unsavedIds.has(entityId)
    );
  }

  function dropDrafts(entityId: string): void {
    editorStore.dropDraft(entityId);
    drafts.dropEntry(entityId);
    groupDrafts.dropEdit(entityId);
  }

  function onGone(entry: Entry): void {
    const own = entriesStore.takeOwnRemoval(entry.entityId);
    const isOpen = studio.selectedEntityId === entry.entityId;

    if (own?.reason === "rename") return;
    if (own) {
      if (!isOpen) return;
      if (own.opens) studio.selectEntry(own.opens);
      else {
        studio.selectEntry(null);
        closeDetail();
      }
      return;
    }

    // Gone in HA (or renamed there): nothing silent when it was open or had edits
    const hadEdits = hasUnsaved(entry.entityId);
    dropDrafts(entry.entityId);
    if (isOpen) {
      studio.selectEntry(null);
      closeDetail();
    }
    if (isOpen || hadEdits) {
      toasts.show({
        text: t(hadEdits ? "toast.goneInHaUnsaved" : "toast.goneInHa", { name: entry.name }),
        tone: "info",
      });
    }
  }

  watch(
    () => entriesStore.entries,
    (next, previous) => {
      const kept = new Set(next.map((entry) => entry.entityId));
      const gone = previous.filter((entry) => !kept.has(entry.entityId));
      if (gone.length === 0) return;

      gone.forEach(onGone);
      // The entity list still holds them, and maybe an old "ausgeblendet" of a switch given back
      if (lookups.entities.length > 0) void lookups.loadEntities(true);
    },
    { flush: "sync" },
  );

  // An open plain entity HA answers as gone (live update, or a row that was out of date): the same,
  // unless HomeAce is giving it a new entity ID right now (the new one opens after that)
  watch(
    () => entityDetail.goneId,
    (entityId) => {
      if (!entityId || studio.selectedEntityId !== entityId) return;
      if (entriesStore.isRemoving(entityId)) return;

      const known = [...lookups.entities, ...lookups.disabledEntities].find(
        (entity) => entity.entityId === entityId,
      );
      studio.selectEntry(null);
      closeDetail();
      toasts.show({ text: t("toast.goneInHa", { name: known?.name ?? entityId }), tone: "info" });
      void lookups.loadEntities(true);
    },
  );
}
