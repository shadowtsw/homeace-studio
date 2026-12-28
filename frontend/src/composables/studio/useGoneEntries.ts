import { watch } from "vue";

import {
  failedRename,
  forgetFailedRename,
  hasFailedRename,
  useFailedRenames,
} from "@/composables/actions/useFailedRenames";
import { isRenamingId } from "@/composables/actions/useRenameId";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { goneText } from "@/utils/entries/goneText";
import { newIdText } from "@/utils/entries/newIdText";

import { useEntryDrafts } from "./useEntryDrafts";
import { useNewIds, type NewId } from "./useNewIds";

type UseGoneEntriesOptions = {
  /** Closes the detail layer on phones; the list stays where it was. */
  closeDetail: () => void;
};

type GoneEntry = Pick<Entry, "entityId" | "name">;

/**
 * Entries that leave the list: deleted here, deleted in HA, or given a new entity ID. One with a new
 * ID in HA stays open under it, with its unsaved edits (0.18, `useNewIds`). Of the others every tab
 * closes, also those in the background (the list stays where it was), instead of showing a
 * gone entity whose properties fail; the switch of a deleted "Schalter als …" opens in its place.
 * Gone without HomeAce, it says so, and edits not saved yet are dropped (nowhere left to save them).
 * The entity list in the browser reloads once, so no gone entity stays behind in "Entitäten". An open
 * plain entity HA no longer has closes the same way (owner 11.12.).
 *
 * The watcher runs in sync with the list: an entity-ID rename sets the new ID only after its reload,
 * and must find the old one still marked as its own. A rename whose request failed may have renamed
 * in HA all the same: its old ID is judged by `useFailedRenames` with every look at the lists (the
 * new ID is there: the edits go along and the new ID opens; neither is: gone in HA like any other).
 */
export function useGoneEntries({ closeDetail }: UseGoneEntriesOptions): void {
  const entriesStore = useEntriesStore();
  const studio = useStudioStore();
  const lookups = useLookupsStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();
  const entityDetail = useEntityDetailStore();
  const detailTabs = useDetailTabsStore();
  const failedRenames = useFailedRenames();
  const { newIdOf } = useNewIds();

  /** HomeAce took it away itself: what it did says so already. */
  function onOwnRemoval({ entityId, opens }: { entityId: string; opens: string | null }): void {
    forgetFailedRename(entityId);
    const isOpen = studio.selectedEntityId === entityId;
    if (isOpen && opens) studio.selectEntry(opens);
    detailTabs.dropGone([entityId]);
    if (isOpen && !opens) closeDetail();
  }

  /** Whether an entry that left the list is news from HA, not HomeAce's own doing. */
  function isNews({ entityId }: GoneEntry): boolean {
    const own = entriesStore.takeOwnRemoval(entityId);
    if (own?.reason === "delete") onOwnRemoval({ entityId, opens: own.opens });
    // After a rename its edits and its tab went along to the new ID already (`useRenameId`, Fund
    // 106). One whose rename failed: whether it is gone or has its new ID, `useFailedRenames` tells
    return !own && !hasFailedRename(entityId);
  }

  /** How it is open right now. The tabs that rest behind the one open entry are none to talk about. */
  function howOpen(entityId: string): "shown" | "behind" | null {
    if (studio.selectedEntityId === entityId) return "shown";
    const isInTab = detailTabs.tabs.some((tab) => tab.entityId === entityId);
    return detailTabs.isLive && isInTab ? "behind" : null;
  }

  /** A new entity ID given in HA: like one given here, unsaved edits and the tab go on with it. */
  function followInHa(news: readonly NewId[]): void {
    const told = news.flatMap(({ from, to, name }) => {
      const hadEdits = entryDrafts.hasUnsaved(from);
      const isOpen = howOpen(from) !== null;
      entryDrafts.move({ from, to });
      detailTabs.move({ from, to });
      if (studio.selectedEntityId === from) studio.selectEntry(to);
      return isOpen || hadEdits ? [{ name, to, hadEdits }] : [];
    });
    if (told.length > 0) toasts.show({ text: newIdText(told), tone: "info" });
  }

  /** Not here any more without HomeAce's doing: renamed in HA, or gone. */
  function missingInHa(missing: readonly GoneEntry[]): void {
    const news = missing.map(({ entityId }) => newIdOf(entityId));
    followInHa(news.filter((move) => move !== null));
    goneInHa(missing.filter((_, index) => !news[index]));
  }

  /** Gone in HA: nothing silent when it was open or had edits. */
  function goneInHa(gone: readonly GoneEntry[]): void {
    const things = gone.map(({ entityId, name }) => ({
      name,
      hadEdits: entryDrafts.hasUnsaved(entityId),
      open: howOpen(entityId),
    }));
    for (const { entityId } of gone) entryDrafts.drop(entityId);
    detailTabs.dropGone(gone.map(({ entityId }) => entityId));
    if (things.some(({ open }) => open === "shown")) closeDetail();

    const told = things.filter(({ open, hadEdits }) => open !== null || hadEdits);
    if (told.length > 0) toasts.show({ text: goneText(told), tone: "info" });
  }

  /**
   * The renames that failed: carried over to the new ID where HA renamed; where both are gone, they
   * are gone in HA like `news`.
   */
  const lookAtFailedRenames = (news: readonly GoneEntry[] = []): void =>
    missingInHa([...news, ...failedRenames.settle()]);

  watch(
    () => entriesStore.entries,
    (next, previous) => {
      const kept = new Set(next.map((entry) => entry.entityId));
      const gone = previous.filter((entry) => !kept.has(entry.entityId));
      if (gone.length === 0) return;

      lookAtFailedRenames(gone.filter(isNews));
      // The entity list still holds them, and maybe an old "ausgeblendet" of a switch given back
      if (lookups.entities.length > 0) void lookups.loadEntities(true);
    },
    { flush: "sync" },
  );

  const knownEntities = () => [...lookups.entities, ...lookups.disabledEntities];

  /**
   * Open plain entities HA no longer has: the same as entries gone in HA, unless HomeAce is giving
   * one a new entity ID right now (the new one opens after that). Entries are the list watcher's.
   */
  function closeGonePlain(entities: readonly GoneEntry[]): void {
    const isGone = ({ entityId }: GoneEntry): boolean =>
      howOpen(entityId) !== null &&
      !entriesStore.isRemoving(entityId) &&
      // The entry list showed the old ID gone already and used the mark up: the rename still runs
      !isRenamingId(entityId) &&
      // Its rename failed and the old ID is still in a list: the next look at the lists tells
      !hasFailedRename(entityId) &&
      !entriesStore.entries.some((entry) => entry.entityId === entityId);

    missingInHa(entities.filter(isGone));
  }

  // While "Entitäten" is shown the entity list follows HA, and is often quicker than the details
  // (which then close without an answer). Batched: a reload sets enabled and disabled one by one.
  watch(knownEntities, (next, previous) => {
    lookAtFailedRenames();

    const kept = new Set(next.map((entity) => entity.entityId));
    closeGonePlain(previous.filter((entity) => !kept.has(entity.entityId)));
  });

  // A rename that failed after HA had renamed already (0.17.3, counter-reviews of Sessions 154 and
  // 163): the lists dropped the old ID while the marks held "gone" back, and nothing fires for it
  // again. So one look when the request has failed and the list was read again; in sync, so the
  // rename knows at once whether its edits went along
  watch(failedRename, () => lookAtFailedRenames(), { flush: "sync" });

  // Otherwise its details ask HA again on live updates, and hear it is gone
  watch(
    () => entityDetail.goneId,
    async (entityId) => {
      if (!entityId) return;

      const known = knownEntities().find((entity) => entity.entityId === entityId);
      // The list tells whether it is gone or has a new entity ID
      await lookups.loadEntities(true);
      closeGonePlain([{ entityId, name: known?.name ?? entityId }]);
    },
  );
}
