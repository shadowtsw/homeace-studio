import { defineStore } from "pinia";
import { ref } from "vue";

import { renameCategory as renameCategoryRequest } from "@/services/categoriesService";
import { ENTRY_ACTION, STATE_OFF, STATE_ON, type EntryAction } from "@/constants/entries";
import {
  fetchEntries,
  moveEntry as moveEntryRequest,
  runEntryAction,
  updateEntry as updateEntryRequest,
  updateEntryExtras,
} from "@/services/entriesService";
import {
  createFlow as createFlowRequest,
  deleteFlow as deleteFlowRequest,
  type NewFlow,
} from "@/services/flowsService";
import {
  createHelper as createHelperRequest,
  deleteHelper as deleteHelperRequest,
  type NewHelper,
} from "@/services/helpersService";
import { deleteScene as deleteSceneRequest } from "@/services/scenesService";
import type { Entry, EntryChanges } from "@/types/entry";

/** The state a switch shows at once; "Ausführen" has none and waits for HA. */
const SWITCHED_STATE: Partial<Record<EntryAction, string>> = {
  [ENTRY_ACTION.turnOn]: STATE_ON,
  [ENTRY_ACTION.turnOff]: STATE_OFF,
};

/**
 * An entry HomeAce takes away itself: deleted (`opens`: what shows in its place, e.g. the switch of a
 * "Schalter als …"), or renamed to a new entity ID (the caller opens the new one).
 */
export type OwnRemoval = { reason: "delete"; opens: string | null } | { reason: "rename" };

export const useEntriesStore = defineStore("entries", () => {
  const entries = ref<Entry[]>([]);
  const isLoading = ref(false);
  const hasLoadError = ref(false);
  /** Actions waiting for HA, per entity ID: the run button spins, the switch is locked. */
  const pendingActions = ref<Record<string, EntryAction>>({});
  /** Entries shown in their new folder while the move is on its way (blass, with a spinner). */
  const pendingMoves = ref<string[]>([]);

  /**
   * Counts the list requests. Moving, switching and live changes reload side by side; an answer
   * that arrives after a newer one would show the older list again (review B3-02).
   */
  let lastRequest = 0;
  /**
   * Entries HomeAce itself takes away (deleting, a new entity ID), until the list shows them gone:
   * their disappearance is no news from HA (`useGoneEntries`). A list answered before the change can
   * still arrive after it, so a mark stays until the entry is seen gone, not only while the request runs.
   */
  const ownRemovals = new Map<string, OwnRemoval>();

  async function load(): Promise<void> {
    const request = ++lastRequest;
    isLoading.value = true;
    hasLoadError.value = false;

    try {
      const answer = await fetchEntries();
      if (request === lastRequest) entries.value = answer;
    } catch (error) {
      if (request === lastRequest) hasLoadError.value = true;
      console.error("Loading entries failed", error);
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * Reloads quietly, without the loading state, e.g. after a live change in HA.
   * Errors are only logged; the list keeps what it had.
   */
  async function refresh(): Promise<void> {
    const request = ++lastRequest;
    try {
      const answer = await fetchEntries();
      if (request !== lastRequest) return;
      entries.value = answer;
      hasLoadError.value = false;
    } catch (error) {
      console.error("Refreshing entries failed", error);
    }
  }

  /**
   * Moves an entry, then reloads quietly: the backend may have created or deleted categories on the
   * way. The entry stands in its new folder at once and goes back if moving fails (decision
   * 28.11.2026, "Lade-Anzeigen"). Errors go to the caller, which shows them.
   */
  async function moveEntry({
    entityId,
    categoryPath,
  }: {
    entityId: string;
    categoryPath: string | null;
  }): Promise<void> {
    const before = moveLocally([{ entityId, categoryPath }]);

    try {
      await moveEntryRequest({ entityId, categoryPath });
      await refresh();
    } catch (error) {
      putBack({ entityIds: [entityId], before });
      throw error;
    } finally {
      settleMoves([entityId]);
    }
  }

  /** Shows the moves at once and marks the entries as moving. @returns Where they were. */
  function moveLocally(
    moves: readonly { entityId: string; categoryPath: string | null }[],
  ): Map<string, string | null> {
    const before = new Map<string, string | null>();
    const targets = new Map(moves.map((move) => [move.entityId, move.categoryPath]));

    entries.value = entries.value.map((entry) => {
      if (!targets.has(entry.entityId)) return entry;
      before.set(entry.entityId, entry.categoryPath);
      return { ...entry, categoryPath: targets.get(entry.entityId) ?? null };
    });
    pendingMoves.value = [...pendingMoves.value, ...targets.keys()];

    return before;
  }

  function putBack({
    entityIds,
    before,
  }: {
    entityIds: readonly string[];
    before: Map<string, string | null>;
  }): void {
    entries.value = entries.value.map((entry) =>
      entityIds.includes(entry.entityId) && before.has(entry.entityId)
        ? { ...entry, categoryPath: before.get(entry.entityId) ?? null }
        : entry,
    );
  }

  function settleMoves(entityIds: readonly string[]): void {
    pendingMoves.value = pendingMoves.value.filter((id) => !entityIds.includes(id));
  }

  /**
   * Moves several entries, one after another: in parallel, two of them could both create the same
   * new category, and HA refuses the second. Reloads once at the end.
   *
   * @returns The IDs that could not be moved, with their errors.
   */
  function moveEntries({
    entityIds,
    categoryPath,
    onStep,
  }: {
    entityIds: readonly string[];
    categoryPath: string | null;
    /** After each entry, moved or not: the folder's counter moves on (0.17.0). */
    onStep?: () => void;
  }): Promise<{ failed: { entityId: string; error: unknown }[] }> {
    return moveEach(
      entityIds.map((entityId) => ({ entityId, categoryPath })),
      onStep,
    );
  }

  /**
   * Like {@link moveEntries}, but every entry has its own target (sorting by area).
   *
   * @returns The IDs that could not be moved, with their errors.
   */
  async function moveEach(
    moves: readonly { entityId: string; categoryPath: string | null }[],
    onStep?: () => void,
  ): Promise<{ failed: { entityId: string; error: unknown }[] }> {
    const failed: { entityId: string; error: unknown }[] = [];
    const before = moveLocally(moves);

    try {
      for (const { entityId, categoryPath } of moves) {
        try {
          await moveEntryRequest({ entityId, categoryPath });
        } catch (error) {
          failed.push({ entityId, error });
        }
        onStep?.();
      }

      putBack({ entityIds: failed.map((item) => item.entityId), before });
      await refresh();
    } finally {
      settleMoves(moves.map((move) => move.entityId));
    }

    return { failed };
  }

  /** Renames a folder in all scopes, then reloads. Errors go to the caller. */
  async function renameCategory({ from, to }: { from: string; to: string }): Promise<number> {
    const renamedCount = await renameCategoryRequest({ from, to });
    await load();

    return renamedCount;
  }

  /** Creates a helper in HA, then reloads. Errors go to the caller. @returns The new entity ID. */
  async function createHelper(helper: NewHelper): Promise<string> {
    const entityId = await createHelperRequest(helper);
    await load();

    return entityId;
  }

  /** Replaces one entry in the list with a fresh copy, without reloading all of them. */
  function replaceEntry(updated: Entry): void {
    entries.value = entries.value.map((entry) =>
      entry.entityId === updated.entityId ? updated : entry,
    );
  }

  /** Changes name, icon, area or labels in HA. Errors go to the caller. */
  async function updateEntry({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntryChanges;
  }): Promise<void> {
    replaceEntry(await updateEntryRequest({ entityId, changes }));
  }

  /**
   * Runs or switches an entry, then reloads quietly to show HA's state. A switch shows its new
   * position at once and goes back if HA refuses (decision 28.11.2026, "Lade-Anzeigen"). While HA
   * has not answered, the entry is in {@link pendingActions}; a second action on it is ignored.
   * Errors go to the caller.
   *
   * @returns Whether it ran; false for an action ignored while another one waits (review B3-01).
   */
  async function runAction({
    entityId,
    action,
  }: {
    entityId: string;
    action: EntryAction;
  }): Promise<boolean> {
    if (pendingActions.value[entityId]) return false;

    const before = entries.value.find((entry) => entry.entityId === entityId);
    const shownState = SWITCHED_STATE[action];
    pendingActions.value = { ...pendingActions.value, [entityId]: action };
    if (before && shownState) replaceEntry({ ...before, state: shownState });

    try {
      await runEntryAction({ entityId, action });
    } catch (error) {
      const now = entries.value.find((entry) => entry.entityId === entityId);
      if (before && shownState && now) replaceEntry({ ...now, state: before.state });
      throw error;
    } finally {
      // Free as soon as HA answered; reading the whole list again need not keep the switch locked
      pendingActions.value = Object.fromEntries(
        Object.entries(pendingActions.value).filter(([id]) => id !== entityId),
      );
    }

    await refresh();
    return true;
  }

  /**
   * Saves favorite or note. The list shows the change at once and goes back if saving fails.
   * Errors go to the caller.
   */
  async function updateExtras({
    entityId,
    extras,
  }: {
    entityId: string;
    extras: { isFavorite?: boolean; note?: string | null };
  }): Promise<void> {
    const before = entries.value.find((entry) => entry.entityId === entityId);

    if (!before) return;

    replaceEntry({
      ...before,
      ...extras,
      note: extras.note === undefined ? before.note : extras.note,
    });

    try {
      await updateEntryExtras({ entityId, extras });
    } catch (error) {
      replaceEntry(before);
      throw error;
    }
  }

  /** Creates an empty automation, script or scene; the list reloads so it opens right away. */
  async function createFlow(flow: NewFlow): Promise<string> {
    const entityId = await createFlowRequest(flow);
    await load();

    return entityId;
  }

  /** Deletes a helper, automation, script or scene in HA (each kind has its own endpoint). */
  async function deleteEntry(entry: Entry): Promise<void> {
    const isFlow = entry.kind === "automation" || entry.kind === "script";

    // "Wieder als Schalter …": the switch is back and opens in place of the deleted helper
    await removing({
      entityId: entry.entityId,
      removal: { reason: "delete", opens: entry.switchAs?.switchId ?? null },
      work: async () => {
        if (isFlow) await deleteFlowRequest(entry.entityId);
        else if (entry.kind === "scene") await deleteSceneRequest(entry.entityId);
        else await deleteHelperRequest(entry.entityId);

        await load();
      },
    });
  }

  /**
   * Runs `work` with `entityId` marked as taken away by HomeAce. If the work fails, the mark goes;
   * otherwise it stays until the list shows the entry gone (`takeOwnRemoval`).
   */
  async function removing<T>({
    entityId,
    removal,
    work,
  }: {
    entityId: string;
    removal: OwnRemoval;
    work: () => Promise<T>;
  }): Promise<T> {
    ownRemovals.set(entityId, removal);
    try {
      const result = await work();
      // Seen gone already (the mark is used up), or never in the list (a plain entity)
      if (!entries.value.some((entry) => entry.entityId === entityId)) ownRemovals.delete(entityId);
      return result;
    } catch (error) {
      ownRemovals.delete(entityId);
      throw error;
    }
  }

  /** Whether HomeAce is taking this entity away right now (a plain entity has no list row to wait for). */
  function isRemoving(entityId: string): boolean {
    return ownRemovals.has(entityId);
  }

  /** Why HomeAce took this entry away, if it did; the mark is used up. */
  function takeOwnRemoval(entityId: string): OwnRemoval | null {
    const removal = ownRemovals.get(entityId) ?? null;
    ownRemovals.delete(entityId);
    return removal;
  }

  return {
    entries,
    isLoading,
    hasLoadError,
    load,
    refresh,
    moveEntry,
    moveEntries,
    moveEach,
    renameCategory,
    createHelper,
    updateEntry,
    runAction,
    pendingActions,
    pendingMoves,
    updateExtras,
    createFlow,
    deleteEntry,
    removing,
    isRemoving,
    takeOwnRemoval,
  };
});
