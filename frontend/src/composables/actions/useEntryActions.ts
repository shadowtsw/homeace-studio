import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { ENTRY_ACTION, type EntryAction } from "@/constants/entries";
import { useBatteryStore } from "@/stores/batteryStore";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry, EntryChanges, RenameTarget } from "@/types/entry";
import { notifyHits } from "@/utils/battery/batteryNotify";
import { enabledFlowToast } from "@/composables/actions/enabledToast";
import { goesToTrash } from "@/utils/entries/entryActions";
import { refOf } from "@/utils/entries/listChanges";

import { useDuplicateEntry, type DuplicateEntry } from "./useDuplicateEntry";
import { useRenameId } from "./useRenameId";
import { useRenameToast } from "./useRenameToast";

type EntryActions = DuplicateEntry & {
  isBusy: Ref<boolean>;
  /** The helper waiting for "really delete?"; null when no confirmation is open. */
  deletingEntry: Ref<Entry | null>;
  save: (options: { entityId: string; changes: EntryChanges }) => Promise<boolean>;
  /** Renames in HA with "Rückgängig" in the toast. @returns Whether HA took the name. */
  rename: (options: { entry: Entry; name: string }) => Promise<boolean>;
  /**
   * The inline name field (list row or title) was confirmed: renames that entry and closes the
   * field; after a failure it stays open with the typed name.
   */
  renameInPlace: (options: { entityId: string; name: string }) => void;
  act: (options: { entry: Entry; action: EntryAction }) => Promise<void>;
  /**
   * "Ausführen" on HomeAce's battery notification waits here: run by hand it reports every device
   * due right now, so it asks first and says how many messages (owner 28.11.). Null when closed.
   */
  checkingBatteries: Ref<{ entry: Entry; count: number } | null>;
  cancelBatteryCheck: () => void;
  confirmBatteryCheck: () => Promise<void>;
  toggleFavorite: (entry: Entry) => Promise<void>;
  saveNote: (options: { entry: Entry; note: string }) => Promise<void>;
  askDelete: (entry: Entry) => void;
  /** The entry in the "deaktivieren?" dialog; null when it is closed. */
  disablingEntry: Ref<Entry | null>;
  /** The entry or plain entity in "Entity-ID ändern", with a suggested ID; null when closed. */
  renamingId: Ref<{ entry: RenameTarget; preset: string | null } | null>;
  startRenameId: (options: { entry: RenameTarget; preset: string | null }) => void;
  cancelRenameId: () => void;
  confirmRenameId: (options: { newEntityId: string; withReferences: boolean }) => Promise<void>;
  askDisable: (entry: Entry) => void;
  cancelDisable: () => void;
  confirmDisable: () => Promise<void>;
  cancelDelete: () => void;
  confirmDelete: () => Promise<void>;
  setFolderColor: (options: { path: string; color: string | null }) => Promise<void>;
};

/**
 * Editing an entry (name, icon, area, labels), actions (on, off, run), favorites, notes,
 * deleting helpers and folder colors, with toasts and catalog texts for errors.
 */
export function useEntryActions(): EntryActions {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const foldersStore = useFoldersStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();
  const entryDrafts = useEntryDrafts();
  const { isHandedOn, listedAt } = useKnownEntries();
  const { renameId } = useRenameId();
  const renameToast = useRenameToast();
  const duplication = useDuplicateEntry({ run });

  const isBusy = ref(false);
  const deletingEntry = ref<Entry | null>(null);
  const disablingEntry = ref<Entry | null>(null);
  const renamingId = ref<{ entry: RenameTarget; preset: string | null } | null>(null);
  const checkingBatteries = ref<{ entry: Entry; count: number } | null>(null);
  const studio = useStudioStore();
  const battery = useBatteryStore();
  const busy = useBusyStore();

  async function runNow({ entry, action }: { entry: Entry; action: EntryAction }): Promise<void> {
    await run({
      action: () => entriesStore.runAction({ ...refOf(entry), action }),
      successText: t(`toast.action.${action}`, { name: entry.name }),
    });
  }

  /** The entry gets its new ID; the open entry and every list follow it (`useRenameId`). */
  async function confirmRenameId(options: {
    newEntityId: string;
    withReferences: boolean;
  }): Promise<void> {
    const current = renamingId.value;
    if (!current) return;

    const { entityId } = current.entry;
    // The request failed but HA had renamed: the dialog on the old ID has nothing left to change
    const onRenamed = (): void => {
      if (renamingId.value?.entry.entityId === entityId) renamingId.value = null;
    };
    const isDone = await run({
      action: () => renameId({ target: current.entry, ...options, onRenamed }),
    });
    if (isDone) renamingId.value = null;
  }

  /** Runs one request; errors become an error toast. @returns Whether it worked. */
  async function run({
    action,
    successText,
  }: {
    /** May answer false: it did not run (e.g. ignored while another action waits), no toast. */
    action: () => Promise<unknown>;
    successText?: string;
  }): Promise<boolean> {
    isBusy.value = true;

    try {
      const hasRun = (await action()) !== false;
      if (successText && hasRun) toasts.show({ text: successText });
      return true;
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
        tone: "error",
      });
      return false;
    } finally {
      isBusy.value = false;
    }
  }

  async function confirmDisable(): Promise<void> {
    const entry = disablingEntry.value;
    if (!entry) return;

    const isDone = await run({
      action: () => entriesStore.updateEntry({ ...refOf(entry), changes: { isDisabled: true } }),
      successText: t("toast.disabled", { name: entry.name }),
    });

    if (isDone) disablingEntry.value = null;
  }

  async function confirmDelete(): Promise<void> {
    const entry = deletingEntry.value;
    if (!entry) return;

    const isDeleted = await run({
      action: () => entriesStore.deleteEntry(entry),
      successText: goesToTrash(entry.kind)
        ? t("toast.deletedToTrash", { name: entry.name })
        : t("toast.deleted", { name: entry.name }),
    });

    if (!isDeleted) return;
    deletingEntry.value = null;
    // The details close, or show the switch of a "Schalter als …" (dummy V75): `useGoneEntries`
    // Unsaved edits of a deleted entry have nowhere to go: the browser must not ask about them.
    // Those under an ID that is another entry's by now are that one's
    if (!isHandedOn(entry)) entryDrafts.drop(entry.entityId);
  }

  async function rename({ entry, name }: { entry: Entry; name: string }): Promise<boolean> {
    const previous = entry.name;
    // Busy from the first moment: the two questions before the rename may take up to 2 s
    isBusy.value = true;
    const toastText = await renameToast.prepare(entry);
    const isDone = await run({
      action: () => entriesStore.updateEntry({ ...refOf(entry), changes: { name } }),
    });
    if (!isDone) return false;
    entryDrafts.followName({ entityId: entry.entityId, name });

    toasts.show({
      text: toastText(name),
      tone: "success",
      undo: () => {
        void run({
          action: async () => {
            await entriesStore.updateEntry({ ...refOf(entry), changes: { name: previous } });
            entryDrafts.followName({ entityId: entry.entityId, name: previous });
          },
          successText: t("toast.undone"),
        });
      },
    });
    return true;
  }

  /** The field stays with the typed name while HA is asked, and after HA refused or was away. */
  async function renameInPlace({ entityId, name }: { entityId: string; name: string }) {
    const entry = entriesStore.entries.find((item) => item.entityId === entityId);
    if (!entry) return studio.stopRename();
    // The one the field was opened for: the list may have another entry under its ID by now
    const registryId = studio.renaming?.registryId ?? entry.registryId;
    studio.keepRename({ entityId, draft: name, isSaving: true });
    const isDone = await rename({ entry: { ...entry, registryId }, name });
    // Another field opened meanwhile is not this one
    if (studio.renaming?.entityId !== entityId) return;
    if (isDone) studio.stopRename();
    else studio.keepRename({ entityId, draft: name, isSaving: false });
  }

  return {
    isBusy,
    deletingEntry,
    save: ({ entityId, changes }) => {
      // A save of the cards names what was saved (Fund 153); on and off keep their short word
      const name = changes.name || entriesStore.entries.find((e) => e.entityId === entityId)?.name;
      return run({
        action: () =>
          busy.track(BUSY_KEY.save(entityId), async () => {
            const flowSetUp = await entriesStore.updateEntry({ entityId, changes });
            if (changes.name) entryDrafts.followName({ entityId, name: changes.name });
            // An automation or script was enabled: its own toast says that HA reloaded (Fund 112)
            if (flowSetUp) toasts.show(enabledFlowToast({ entityId, flowSetUp }));
            return flowSetUp === null;
          }),
        successText:
          changes.isDisabled === undefined && name
            ? t("helperSettings.saved", { name })
            : t("toast.saved"),
      });
    },
    ...duplication,
    rename,
    renameInPlace: (options) => void renameInPlace(options),
    act: async ({ entry, action }) => {
      const notify = battery.notify?.automation;
      if (action === ENTRY_ACTION.run && notify && notify.entityId === entry.entityId) {
        checkingBatteries.value = {
          entry,
          count: notifyHits(battery.devices, notify.options).length,
        };
        return;
      }
      await runNow({ entry, action });
    },
    checkingBatteries,
    cancelBatteryCheck: () => {
      checkingBatteries.value = null;
    },
    confirmBatteryCheck: async () => {
      const check = checkingBatteries.value;
      if (!check) return;
      checkingBatteries.value = null;
      await runNow({ entry: check.entry, action: ENTRY_ACTION.run });
    },
    toggleFavorite: async (entry) => {
      await run({
        action: () =>
          entriesStore.updateExtras({
            ...refOf(entry),
            extras: { isFavorite: !entry.isFavorite },
          }),
      });
    },
    saveNote: async ({ entry, note }) => {
      // Saving on blur without a change would only cause a request and a toast.
      if (note.trim() === (entry.note ?? "")) return;

      await run({
        action: () => entriesStore.updateExtras({ ...refOf(entry), extras: { note } }),
        successText: t("toast.noteSaved"),
      });
    },
    askDelete: (entry) => (deletingEntry.value = entry),
    disablingEntry,
    renamingId,
    startRenameId: ({ entry, preset }) => {
      const registryId = entry.registryId ?? listedAt(entry.entityId)?.registryId;
      renamingId.value = { entry: { ...entry, registryId }, preset };
    },
    cancelRenameId: () => (renamingId.value = null),
    confirmRenameId,
    askDisable: (entry) => (disablingEntry.value = entry),
    cancelDisable: () => (disablingEntry.value = null),
    confirmDisable,
    cancelDelete: () => (deletingEntry.value = null),
    confirmDelete,
    setFolderColor: async ({ path, color }) => {
      await run({ action: () => foldersStore.setColor({ path, color }) });
    },
  };
}
