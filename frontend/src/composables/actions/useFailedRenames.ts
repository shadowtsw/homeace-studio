import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { RenameTarget } from "@/types/entry";

/** What the lists say of a failed rename: HA renamed, the old ID is still there, or both are gone. */
type Outcome = "renamed" | "open" | "gone";

/**
 * One try of "Entity-ID ändern" whose request failed. The failure does not tell whether HA renamed:
 * the answer may have got lost, the page gave up after 60 s, or the backend failed after the
 * registry had the new ID. Only the lists tell, now or with a later reload. A try the backend
 * refused before it asked HA is not one of these (`isRefusedBeforeRename`): nothing happened.
 */
export type FailedRename = RenameTarget & {
  newEntityId: string;
  /** "… mit umbenennen" was ticked: unsaved edits of other entries get the new ID too. */
  withReferences: boolean;
  /** A list had the new ID before the request: HA refuses that rename, so it never happened. */
  wasTaken: boolean;
  /** HA renamed after all: the dialog on the old ID has nothing left to change. */
  onRenamed?: () => void;
  /**
   * What the lists told of the old ID in the end, the same for every try for it (HA may have done
   * an earlier one); not set while the old ID is still listed.
   */
  outcome?: Exclude<Outcome, "open">;
};

/**
 * The failed tries nobody has an answer for yet, by their old ID, the newest last. A try with
 * another new ID does not make the earlier one void: HA may have done that one, and then the entry
 * lives under its new ID (counter-review of Session 195, Fund 2).
 */
const open = new Map<string, FailedRename[]>();

/**
 * Old IDs with a rename request that has no answer yet. An earlier try is kept while a new one
 * runs; when the lists drop the old ID meanwhile, that may be the new try working, and its answer
 * tells. Nothing is judged for such an ID until then.
 */
const asking = new Set<string>();
export const renameAsked = (entityId: string): void => void asking.add(entityId);
export const renameAnswered = (entityId: string): void => void asking.delete(entityId);

/**
 * The try that failed last, set once the list was read again (a refused one at once: an earlier
 * try may still be open): `useGoneEntries` looks at the open ones then, in sync, so the rename
 * knows the `outcome` when it goes on.
 */
export const failedRename = shallowRef<FailedRename | null>(null);

/** Kept until the lists show what became of the old ID; a new try for the same new ID replaces it. */
export function noteFailedRename(failed: FailedRename): void {
  const earlier = open.get(failed.entityId) ?? [];
  const others = earlier.filter((one) => one.newEntityId !== failed.newEntityId);
  open.set(failed.entityId, [...others, failed]);
}
/** A try worked, or HomeAce removed the entry itself: no question is left. */
export const forgetFailedRename = (entityId: string): void => void open.delete(entityId);
export const hasFailedRename = (entityId: string): boolean => open.has(entityId);

/**
 * What became of the renames that failed (0.17.3, counter-review of Session 163, Fund 3). Before,
 * a rename that failed after HA had renamed dropped the unsaved edits and said "gibt es in Home
 * Assistant nicht mehr", though the entry lived on under its new ID.
 *
 * @returns `settle`, which looks at every open one again.
 */
export function useFailedRenames() {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const studio = useStudioStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();
  const detailTabs = useDetailTabsStore();

  /**
   * Each list on its own: one read after the rename has a new ID without the old one, one read
   * before it still has the old ID. A list is never taken for fresh because another one is.
   *
   * @returns The try HA did (the newest first: an earlier one is the second guess), else whether
   *   the old ID is still listed ("open") or in no list ("gone").
   */
  function whatBecameOf({
    entityId,
    tries,
  }: {
    entityId: string;
    tries: FailedRename[];
  }): FailedRename | Exclude<Outcome, "renamed"> {
    const lists = [entriesStore.entries, [...lookups.entities, ...lookups.disabledEntities]].map(
      (list) => new Set(list.map((item) => item.entityId)),
    );

    const done = [...tries]
      .reverse()
      .find(
        ({ newEntityId, wasTaken }) =>
          !wasTaken && lists.some((ids) => ids.has(newEntityId) && !ids.has(entityId)),
      );
    if (done) return done;
    return lists.some((ids) => ids.has(entityId)) ? "open" : "gone";
  }

  /** HA has the new ID: the same as after a rename that worked (`useRenameId`), and it says so. */
  function carryOver({ entityId, newEntityId, withReferences }: FailedRename): void {
    const move = { from: entityId, to: newEntityId };
    // The old ID is in no entity any more: edits that name it would save a dead one (Frage 3)
    if (withReferences) entryDrafts.renameId(move);
    // Unsaved edits go along and stay unsaved (Fund 106)
    entryDrafts.move(move);
    // An open tab goes on with it, also one in the background
    detailTabs.move(move);
    if (studio.selectedEntityId === entityId) studio.selectEntry(newEntityId);
    void lookups.loadEntities(true);

    // Which references got the new ID, nobody here knows: the answer never came
    toasts.show({
      text: t("renameId.renamedCheck", { id: newEntityId }),
      tone: "error",
      isLong: true,
    });
  }

  /**
   * Looks at every open one again. Renamed ones are carried over to their new ID; those whose old
   * ID is still listed stay open (nothing happened, or the list is older than the rename), and so
   * do those a new try is asking for right now.
   *
   * @returns Those in no list under any of their IDs: gone in HA, for the caller to say.
   */
  function settle(): FailedRename[] {
    const gone: FailedRename[] = [];

    for (const [entityId, tries] of open) {
      if (asking.has(entityId)) continue;
      const found = whatBecameOf({ entityId, tries });
      if (found === "open") continue;

      open.delete(entityId);
      const outcome = found === "gone" ? "gone" : "renamed";
      for (const one of tries) one.outcome = outcome;
      if (found === "gone") {
        // One entry is gone, however often its rename was tried
        gone.push(...tries.slice(-1));
        continue;
      }
      carryOver(found);
      // The dialog on the old ID has nothing left to change, whichever try it was
      for (const one of tries) one.onRenamed?.();
    }

    return gone;
  }

  return { settle };
}
