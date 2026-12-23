import { watch } from "vue";
import { useI18n } from "vue-i18n";

import {
  failedRename,
  forgetFailedRename,
  hasFailedRename,
  useFailedRenames,
} from "@/composables/actions/useFailedRenames";
import { isRenamingId } from "@/composables/actions/useRenameId";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { useEntryDrafts } from "./useEntryDrafts";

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
 * and must find the old one still marked as its own. A rename whose request failed may have renamed
 * in HA all the same: its old ID is judged by `useFailedRenames` with every look at the lists (the
 * new ID is there: the edits go along and the new ID opens; neither is: gone in HA like any other).
 */
export function useGoneEntries({ closeDetail }: UseGoneEntriesOptions): void {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const studio = useStudioStore();
  const lookups = useLookupsStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();
  const entityDetail = useEntityDetailStore();
  const failedRenames = useFailedRenames();

  function onGone(entry: Entry): void {
    const own = entriesStore.takeOwnRemoval(entry.entityId);
    const isOpen = studio.selectedEntityId === entry.entityId;

    // Its edits went along to the new ID already (`useEntryActions.confirmRenameId`, Fund 106)
    if (own?.reason === "rename") return;
    if (own) {
      forgetFailedRename(entry.entityId);
      if (!isOpen) return;
      if (own.opens) studio.selectEntry(own.opens);
      else {
        studio.selectEntry(null);
        closeDetail();
      }
      return;
    }
    // A rename of it failed: whether it is gone or has its new ID, the look below tells
    if (hasFailedRename(entry.entityId)) return;

    goneInHa(entry);
  }

  /** The renames that failed: carried over to the new ID where HA renamed, said where both are gone. */
  const lookAtFailedRenames = (): void => failedRenames.settle().forEach(goneInHa);

  /** Gone in HA (or renamed there): nothing silent when it was open or had edits. */
  function goneInHa({ entityId, name }: Pick<Entry, "entityId" | "name">): void {
    const isOpen = studio.selectedEntityId === entityId;
    const hadEdits = entryDrafts.hasUnsaved(entityId);
    entryDrafts.drop(entityId);
    if (isOpen) {
      studio.selectEntry(null);
      closeDetail();
    }
    if (isOpen || hadEdits) {
      toasts.show({
        text: t(hadEdits ? "toast.goneInHaUnsaved" : "toast.goneInHa", { name }),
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
      lookAtFailedRenames();
      // The entity list still holds them, and maybe an old "ausgeblendet" of a switch given back
      if (lookups.entities.length > 0) void lookups.loadEntities(true);
    },
    { flush: "sync" },
  );

  const knownEntities = () => [...lookups.entities, ...lookups.disabledEntities];

  /**
   * An open plain entity HA no longer has: the same as an entry gone in HA, unless HomeAce is giving
   * it a new entity ID right now (the new one opens after that). Entries are the list watcher's.
   */
  function closeGonePlain({ entityId, name }: { entityId: string; name: string }): void {
    if (studio.selectedEntityId !== entityId || entriesStore.isRemoving(entityId)) return;
    // The entry list showed the old ID gone already and used the mark up: the rename still runs
    if (isRenamingId(entityId)) return;
    // Its rename failed and the old ID is still in a list: the next look at the lists tells
    if (hasFailedRename(entityId)) return;
    if (entriesStore.entries.some((entry) => entry.entityId === entityId)) return;

    studio.selectEntry(null);
    closeDetail();
    toasts.show({ text: t("toast.goneInHa", { name }), tone: "info" });
  }

  // While "Entitäten" is shown the entity list follows HA, and is often quicker than the details
  // (which then close without an answer). Batched: a reload sets enabled and disabled one by one.
  watch(knownEntities, (next, previous) => {
    lookAtFailedRenames();

    const entityId = studio.selectedEntityId;
    const before = entityId ? previous.find((entity) => entity.entityId === entityId) : undefined;
    if (!entityId || !before || next.some((entity) => entity.entityId === entityId)) return;

    closeGonePlain({ entityId, name: before.name });
  });

  // A rename that failed after HA had renamed already (0.17.3, counter-reviews of Sessions 154 and
  // 163): the lists dropped the old ID while the marks held "gone" back, and nothing fires for it
  // again. So one look when the request has failed and the list was read again; in sync, so the
  // rename knows at once whether its edits went along
  watch(failedRename, lookAtFailedRenames, { flush: "sync" });

  // Otherwise its details ask HA again on live updates, and hear it is gone
  watch(
    () => entityDetail.goneId,
    (entityId) => {
      if (!entityId) return;

      const known = knownEntities().find((entity) => entity.entityId === entityId);
      closeGonePlain({ entityId, name: known?.name ?? entityId });
      void lookups.loadEntities(true);
    },
  );
}
