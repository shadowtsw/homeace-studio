import { nextTick, ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { plainNameOf } from "@/core/entries/plainName";
import { duplicateEntry } from "@/services/entriesService";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { refOf } from "@/utils/entries/listChanges";

type DuplicateOptions = { entry: Entry; place?: "list" | "title" };

/** Runs one request with an error toast (`useEntryActions.run`). @returns Whether it worked. */
type Run = (options: { action: () => Promise<void> }) => Promise<boolean>;

export type DuplicateEntry = {
  /** Copies an automation, script, scene or helper, opens the copy and lets the user name it. */
  duplicate: (options: DuplicateOptions) => Promise<void>;
  /**
   * The entry in "„…“ duplizieren": it has unsaved edits, so the user chooses whether they go into
   * the copy (owner 22.12.). Null when the dialog is closed.
   */
  duplicating: Ref<Required<DuplicateOptions> | null>;
  cancelDuplicate: () => void;
  confirmDuplicate: (options: { withEdits: boolean }) => Promise<void>;
};

/**
 * "Duplizieren": one click without unsaved edits; with them it asks first. "Mit Änderungen" puts the
 * edits on the copy as unsaved work (dot, footer, "In HA speichern" as always) and never saves the
 * copy with them in HA (`docs/ui/layout.md`, "Unsaved work"); the original keeps its edits.
 */
export function useDuplicateEntry({ run }: { run: Run }): DuplicateEntry {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const groupDrafts = useGroupDraftsStore();
  const entryDrafts = useEntryDrafts();
  const studio = useStudioStore();
  const toasts = useToastStore();
  const busy = useBusyStore();

  const duplicating = ref<Required<DuplicateOptions> | null>(null);

  /** The toast after copying: an automation copy starts switched off, a helper with a fresh value. */
  function doneText({ entry, leftOut }: { entry: Entry; leftOut: number }): string {
    if (entry.kind === "automation") return t("toast.duplicatedOff");
    if (entry.isGroupHelper && leftOut)
      return t("group.copiedLeftOut", { count: leftOut }, leftOut);
    // A template helper computes its state, so the copy has the same one
    if (entry.kind === "helper" && !entry.isGroupHelper && !entry.isTemplateHelper) {
      return t("toast.duplicatedHelper");
    }
    return t("toast.duplicated");
  }

  /** The copy gets the edits; when that fails the copy is there without them, and the toast says so. */
  async function copyEdits({ from, to }: { from: string; to: string }): Promise<boolean> {
    try {
      await entryDrafts.copy({ from, to });
      return true;
    } catch (error) {
      console.error("Copying the unsaved edits failed", error);
      toasts.show({ text: t("toast.duplicatedEditsFailed"), tone: "error" });
      return false;
    }
  }

  async function copy({
    entry,
    place,
    withEdits,
  }: Required<DuplicateOptions> & { withEdits: boolean }): Promise<void> {
    await run({
      action: () =>
        busy.track(BUSY_KEY.duplicate(entry.entityId), async () => {
          const { entityId, leftOutMembers = 0 } = await duplicateEntry({
            ...refOf(entry),
            // A tab or line break in an old HA name becomes a space: the backend refuses it (0.18.0)
            name: t("detail.copyName", { name: plainNameOf(entry.name).trim() }),
          });
          // The copy's settings say which members were left out, until another entry is opened.
          groupDrafts.noteCopy({ entityId, leftOut: leftOutMembers });
          // Before the copy opens, so it opens with them
          const hasEdits = withEdits && (await copyEdits({ from: entry.entityId, to: entityId }));
          await entriesStore.load();
          studio.selectEntry(entityId);
          // The name opens where the user started: in the list when the copy's row is shown there.
          await nextTick();
          const row = document.querySelector(`[data-entity-id="${CSS.escape(entityId)}"]`);
          studio.startRename({ entityId, place: place === "list" && row ? "list" : "title" });
          toasts.show({
            text: doneText({ entry, leftOut: leftOutMembers }),
            ...(hasEdits ? { detail: t("toast.duplicatedWithEdits") } : {}),
          });
        }),
    });
  }

  return {
    duplicate: async ({ entry, place = "title" }) => {
      if (entryDrafts.hasUnsaved(entry.entityId)) {
        duplicating.value = { entry, place };
        return;
      }
      await copy({ entry, place, withEdits: false });
    },
    duplicating,
    cancelDuplicate: () => (duplicating.value = null),
    confirmDuplicate: async ({ withEdits }) => {
      const asked = duplicating.value;
      if (!asked) return;
      duplicating.value = null;
      await copy({ ...asked, withEdits });
    },
  };
}
