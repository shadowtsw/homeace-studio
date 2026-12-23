import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { RenameTarget } from "@/types/entry";

/** What the lists say of a failed rename: HA renamed, the old ID is still there, or both are gone. */
type Outcome = "renamed" | "open" | "gone";

/**
 * An "Entity-ID ändern" whose request failed. The failure does not tell whether HA renamed: the
 * answer may have got lost, the page gave up after 60 s, or the backend failed after the registry
 * had the new ID. Only the lists tell, now or with a later reload.
 */
export type FailedRename = RenameTarget & {
  newEntityId: string;
  /** "… mit umbenennen" was ticked: unsaved edits of other entries get the new ID too. */
  withReferences: boolean;
  /** A list had the new ID before the request: HA refuses that rename, so it never happened. */
  wasTaken: boolean;
  /** HA renamed after all: the dialog on the old ID has nothing left to change. */
  onRenamed?: () => void;
  /** What the lists told in the end; not set while the old ID is still listed. */
  outcome?: Exclude<Outcome, "open">;
};

/** The failed renames nobody has an answer for yet, by their old ID. */
const open = new Map<string, FailedRename>();

/**
 * The rename that failed last, set once the list was read again: `useGoneEntries` looks at the
 * open ones then, in sync, so the rename knows the `outcome` when it goes on.
 */
export const failedRename = shallowRef<FailedRename | null>(null);

/** Kept until the lists show what became of it; a new try for the same ID replaces it. */
export const noteFailedRename = (failed: FailedRename): void =>
  void open.set(failed.entityId, failed);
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

  /**
   * Each list on its own: one read after the rename has the new ID without the old one, one read
   * before it still has the old ID. A list is never taken for fresh because another one is.
   */
  function outcomeOf({ entityId, newEntityId, wasTaken }: FailedRename): Outcome {
    const lists = [entriesStore.entries, [...lookups.entities, ...lookups.disabledEntities]].map(
      (list) => new Set(list.map((item) => item.entityId)),
    );

    const isRenamed = lists.some((ids) => ids.has(newEntityId) && !ids.has(entityId));
    if (isRenamed && !wasTaken) return "renamed";
    return lists.some((ids) => ids.has(entityId)) ? "open" : "gone";
  }

  /** HA has the new ID: the same as after a rename that worked (`useRenameId`), and it says so. */
  function carryOver({ entityId, newEntityId, withReferences, onRenamed }: FailedRename): void {
    const move = { from: entityId, to: newEntityId };
    // The old ID is in no entity any more: edits that name it would save a dead one (Frage 3)
    if (withReferences) entryDrafts.renameId(move);
    // Unsaved edits go along and stay unsaved (Fund 106)
    entryDrafts.move(move);
    if (studio.selectedEntityId === entityId) studio.selectEntry(newEntityId);
    void lookups.loadEntities(true);

    // Which references got the new ID, nobody here knows: the answer never came
    toasts.show({
      text: t("renameId.renamedCheck", { id: newEntityId }),
      tone: "error",
      isLong: true,
    });
    onRenamed?.();
  }

  /**
   * Looks at every open one again. Renamed ones are carried over to their new ID; those whose old
   * ID is still listed stay open (nothing happened, or the list is older than the rename).
   *
   * @returns Those in no list under either ID: gone in HA, for the caller to say.
   */
  function settle(): FailedRename[] {
    const gone: FailedRename[] = [];

    for (const failed of open.values()) {
      const outcome = outcomeOf(failed);
      if (outcome === "open") continue;

      open.delete(failed.entityId);
      failed.outcome = outcome;
      if (outcome === "renamed") carryOver(failed);
      else gone.push(failed);
    }

    return gone;
  }

  return { settle };
}
