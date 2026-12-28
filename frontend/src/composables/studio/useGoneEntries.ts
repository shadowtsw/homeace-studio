import { nextTick, watch } from "vue";

import {
  failedRename,
  forgetFailedRename,
  hasFailedRename,
  useFailedRenames,
} from "@/composables/actions/useFailedRenames";
import { isRenamingId, noteFollowed } from "@/composables/actions/useRenameId";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import { goneText } from "@/utils/entries/goneText";
import { isSameThing, listChanges, type Listed, type NewId } from "@/utils/entries/listChanges";
import { newIdText } from "@/utils/entries/newIdText";

import { useDisplacedTabs } from "./useDisplacedTabs";
import { useEntryDrafts } from "./useEntryDrafts";
import { useHeldRows } from "./useHeldRows";

type UseGoneEntriesOptions = {
  /** Closes the detail layer on phones; the list stays where it was. */
  closeDetail: () => void;
};

/** What a fresh list showed. `isOwn`: HomeAce gave the new ID itself and says so elsewhere. */
type News = {
  renamed: readonly (NewId & { isOwn?: boolean })[];
  gone: readonly Listed[];
  /** The list as it was before; without it the lists of now, for what no fresh list tells. */
  before?: readonly Listed[];
};

/**
 * Entries that leave the list, or have another entity ID in it. HA's own ID of each tells which
 * (`listChanges`): one with a new ID stays open under it, with its unsaved edits (0.18), whoever gave
 * it and whether or not HomeAce heard of it. Of one that is gone every tab closes, also those in the
 * background (the list stays where it was), instead of showing a gone entity whose properties fail;
 * the switch of a deleted "Schalter als …" opens in its place. Gone without HomeAce, it says so, and
 * edits not saved yet are dropped (nowhere left to save them). The entity list in the browser reloads
 * once, so no gone entity stays behind in "Entitäten". An open plain entity follows the same way
 * (owner 11.12.). Ticks, a drag and an open context menu do too (`useHeldRows`).
 *
 * Everything one list shows happens in one go: an ID may be handed on, and edits must never lie under
 * an ID that is another entry's by now, not even for a moment (Fund 132).
 *
 * The watcher runs in sync with the list, so nothing on the page sees the new list with the old tabs
 * and edits. A rename whose request failed may have renamed in HA all the same: `useFailedRenames`
 * judges it with every look at the lists.
 */
export function useGoneEntries({ closeDetail }: UseGoneEntriesOptions): void {
  const entriesStore = useEntriesStore();
  const studio = useStudioStore();
  const lookups = useLookupsStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();
  const entityDetail = useEntityDetailStore();
  const detailTabs = useDetailTabsStore();
  const detailCache = useDetailCacheStore();
  const failedRenames = useFailedRenames();
  const heldRows = useHeldRows();
  const displacedTabs = useDisplacedTabs({ howOpen });

  /** HomeAce took it away itself: what it did says so already. */
  function onOwnRemoval({ entityId, opens }: { entityId: string; opens: string | null }): void {
    forgetFailedRename(entityId);
    const isOpen = studio.selectedEntityId === entityId;
    if (isOpen && opens) studio.selectEntry(opens);
    entryDrafts.drop(entityId);
    detailCache.follow({ renamed: [], gone: [{ entityId }] });
    detailTabs.dropGone([entityId]);
    if (isOpen && !opens) closeDetail();
  }

  /** Whether an entry that left the list is news from HA, not HomeAce's own doing. */
  function isNews({ entityId }: Listed): boolean {
    const own = entriesStore.takeOwnRemoval(entityId);
    if (own?.reason === "delete") onOwnRemoval({ entityId, opens: own.opens });
    // One whose rename failed: whether it is gone or has its new ID, `useFailedRenames` tells
    return !own && !hasFailedRename(entityId);
  }

  /** How it is open right now. The tabs that rest behind the one open entry are none to talk about. */
  function howOpen(entityId: string): "shown" | "behind" | null {
    if (studio.selectedEntityId === entityId) return "shown";
    const isInTab = detailTabs.tabs.some((tab) => tab.entityId === entityId);
    return detailTabs.isLive && isInTab ? "behind" : null;
  }

  /** What had edits or was open, before anything moves: only that is worth a word. */
  function wordsFor({ renamed, gone }: News): string[] {
    const toldRenamed = renamed
      .filter(({ from, isOwn }) => !isOwn && (howOpen(from) || entryDrafts.hasUnsaved(from)))
      .map(({ from, to, name }) => ({ name, to, hadEdits: entryDrafts.hasUnsaved(from) }));
    const toldGone = gone
      .map(({ entityId, name }) => ({
        name,
        hadEdits: entryDrafts.hasUnsaved(entityId),
        open: howOpen(entityId),
      }))
      .filter(({ open, hadEdits }) => open !== null || hadEdits);
    return [newIdText(toldRenamed), goneText(toldGone)].filter((text) => text !== "");
  }

  /** The renamed one that is open is selected under its new ID. */
  function selectNewId(renamed: readonly NewId[], shownBefore: string | null): void {
    const shown = renamed.find(({ from }) => from === studio.selectedEntityId);
    if (!shown) return;
    if (shown.to !== shownBefore) return studio.selectEntry(shown.to);
    // It took the place and the ID of the one shown until now: without a step between, the page
    // would see the same ID as before and go on showing what it had loaded for the other one
    void nextTick(() => {
      if (studio.selectedEntityId === shown.from) studio.selectEntry(shown.to);
    });
  }

  /**
   * Edits nobody in the lists has a claim to, under an ID that is somebody's now. Whoever had the ID
   * before already has moved before: those edits are its own (counter-review 286, finding 1).
   */
  function ownerless({ renamed, gone, before = entriesStore.entries }: News): Listed[] {
    const hadIt = ({ to, registryId }: NewId): boolean =>
      before.some((item) => item.entityId === to && !!registryId && item.registryId === registryId);
    const known = new Set([
      ...renamed.map(({ from }) => from),
      ...gone.map(({ entityId }) => entityId),
    ]);
    return renamed
      .filter((one) => !known.has(one.to) && !hadIt(one) && entryDrafts.hasUnsaved(one.to))
      .map(({ to }) => ({ entityId: to, name: to }));
  }

  /** Tabs, edits and the selection follow what a list showed; nothing silent that was open or edited. */
  function follow({ renamed, gone: listedGone, before }: News): void {
    const gone = [...listedGone, ...ownerless({ renamed, gone: listedGone, before })];
    if (renamed.length + gone.length === 0) return;

    const shownBefore = studio.selectedEntityId;
    const isShownGone = gone.some(({ entityId }) => entityId === shownBefore);
    const words = wordsFor({ renamed, gone });

    // The gone ones first: a renamed one may have an ID of theirs by now
    for (const { entityId } of gone) {
      entryDrafts.drop(entityId);
      // Else its details would stand for the next one that has its ID
      entityDetail.close(entityId);
    }
    if (gone.length > 0) detailTabs.dropGone(gone.map(({ entityId }) => entityId));
    // Before anything opens under the new IDs: what is remembered carries the old ones
    detailCache.follow({ renamed, gone });
    displacedTabs.note(renamed);
    entryDrafts.move(renamed);
    entityDetail.follow(renamed);
    detailTabs.move(renamed);
    selectNewId(renamed, shownBefore);
    for (const { from } of renamed) noteFollowed(from);
    if (isShownGone) closeDetail();

    for (const text of words) toasts.show({ text, tone: "info" });
    void displacedTabs.bringBack();
  }

  /** The news of a list, and what it says of the renames whose request failed. */
  function look({ renamed, gone, before }: News = { renamed: [], gone: [] }): void {
    const failed = failedRenames.settle();
    const seen = new Set(renamed.map(({ from }) => from));
    const others = failed.renamed.filter(({ from }) => !seen.has(from));
    follow({
      renamed: [...renamed, ...others.map((one) => ({ ...one, isOwn: true }))],
      gone: [...gone, ...failed.gone],
      before,
    });
    failed.tell();
  }

  watch(
    () => entriesStore.entries,
    (next, previous) => {
      const changes = listChanges({ previous, next });
      const { renamed, gone } = changes;
      if (renamed.length + gone.length === 0) return;

      heldRows.follow("entry", changes);
      look({
        renamed: renamed.map((one) => ({
          ...one,
          isOwn: !isNews({ entityId: one.from, name: one.name }),
        })),
        gone: gone.filter(isNews),
        before: previous,
      });
      // The entity list still holds them, and maybe an old "ausgeblendet" of a switch given back
      if (lookups.entities.length > 0) void lookups.loadEntities(true);
    },
    { flush: "sync" },
  );

  const knownEntities = () => [...lookups.entities, ...lookups.disabledEntities];

  /**
   * Whether the entity list is the one to ask about it: an open plain entity. Entries are the entry
   * list's, also one that has the ID by now, and so is everything HomeAce removes itself.
   */
  const isOpenPlain = ({ entityId, registryId }: Pick<Listed, "entityId" | "registryId">) =>
    howOpen(entityId) !== null &&
    !entriesStore.isRemoving(entityId) &&
    !entriesStore.entries.some(
      (entry) => entry.entityId === entityId || isSameThing(entry, { entityId, registryId }),
    );
  /**
   * Gone for good? Not while HomeAce gives it a new ID right now (the new one opens after that; the
   * entry list may have used its mark up), nor when that failed and the next look tells.
   */
  const isGonePlain = (entity: Listed): boolean =>
    isOpenPlain(entity) && !isRenamingId(entity.entityId) && !hasFailedRename(entity.entityId);

  // While "Entitäten" is shown the entity list follows HA, and is often quicker than the details
  // (which then close without an answer). Batched: a reload sets enabled and disabled one by one.
  watch(knownEntities, (next, previous) => {
    const changes = listChanges({ previous, next });
    const { renamed, gone } = changes;
    // Of all rows, not only the open ones
    heldRows.follow("entity", changes);
    detailCache.forget([...gone, ...renamed.map(({ from: entityId }) => ({ entityId }))]);
    const registryIds = new Map(previous.map((item) => [item.entityId, item.registryId]));
    look({
      renamed: renamed
        .filter(({ from }) => isOpenPlain({ entityId: from, registryId: registryIds.get(from) }))
        .map((one) => ({ ...one, isOwn: isRenamingId(one.from) || hasFailedRename(one.from) })),
      gone: gone.filter(isGonePlain),
      before: previous,
    });
  });

  // A rename that failed after HA had renamed already (0.17.3, counter-reviews of Sessions 154 and
  // 163): the lists dropped the old ID while the marks held "gone" back, and nothing fires for it
  // again. So one look when the request has failed and the list was read again; in sync, so the
  // rename knows at once whether its edits went along
  watch(failedRename, () => look(), { flush: "sync" });

  /** The open plain entity as the list has it, else as its details know it. */
  function openPlain(entityId: string): Listed {
    const shown = entityDetail.current;
    const listed = knownEntities().find((item) => item.entityId === entityId);
    if (listed && (!shown || isSameThing(listed, shown))) return listed;
    return { entityId, name: shown?.displayName ?? entityId, registryId: shown?.registryId };
  }

  // Otherwise its details ask HA again on live updates, and hear it is gone, or that another one has
  // its ID (counter-review 286, finding 4)
  watch(
    () => entityDetail.goneId,
    async (entityId) => {
      if (!entityId) return;

      const entity = openPlain(entityId);
      await lookups.loadEntities(true);
      if (!isGonePlain(entity)) return;
      // The list tells whether it is gone or has a new entity ID; the watcher above hears it first
      await nextTick();
      if (entityDetail.goneId !== entityId || !isGonePlain(entity)) return;
      const news = listChanges({ previous: [entity], next: knownEntities() });
      const isTold = news.renamed.length + news.gone.length > 0;
      // The list did not come: HA itself said "gone". That another one has its ID tells too little
      if (isTold || !entityDetail.isTaken) look(isTold ? news : { renamed: [], gone: [entity] });
    },
  );
}
