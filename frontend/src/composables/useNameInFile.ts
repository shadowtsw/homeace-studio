import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAlignNames } from "@/composables/actions/useAlignNames";
import { useRunningNote } from "@/composables/blueprints/useRunningNote";
import { FLOW_KINDS } from "@/constants/entries";
import { fetchNameInFile, type NameInFileState } from "@/services/entriesService";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

export type NameInFile = {
  /** Null until read, and for entries without a registry entry. */
  state: Ref<NameInFileState | null>;
  /** Why renaming leaves the name in the file, for the field's hint; undefined when it does not. */
  keptHint: ComputedRef<string | undefined>;
  /** "Läuft gerade: …" while the flow runs and saving the name or "Angleichen" would end it. */
  runningNote: ComputedRef<string | undefined>;
  isAligning: Ref<boolean>;
  /** "Angleichen": writes the entry's name into its file. */
  align: () => Promise<void>;
};

/**
 * The name in the entry's own file for the name field under "Eigenschaften" (0.17.3, question 4),
 * read from the backend's one decision (`GET /entries/:id/name-in-file`), again after each rename.
 * "Angleichen" writes it the same way as the check-up card. `typed` is the name in the field.
 */
export function useNameInFile(entry: Ref<Entry>, typed: Ref<string>): NameInFile {
  const { t } = useI18n();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const aligner = useAlignNames();
  const state = ref<NameInFileState | null>(null);
  const isAligning = ref(false);

  async function load(): Promise<void> {
    const { entityId, isInRegistry } = entry.value;
    if (!isInRegistry) {
      state.value = null;
      return;
    }
    const read = await fetchNameInFile(entityId).catch(() => null);
    if (entry.value.entityId === entityId) state.value = read;
  }

  watch(() => [entry.value.entityId, entry.value.name], load, { immediate: true });

  /**
   * Only where HA does not let HomeAce write a flow's file, as before 0.17.3; a scene or helper
   * from YAML gets no hint here (question to the owner).
   */
  const keptHint = computed(() => {
    const read = state.value;
    if (read?.status !== "kept") return undefined;
    const alias = read.alias ?? entry.value.name;
    if (read.reason === "number") return t("detail.nameStaysInFileNumber", { alias });
    return read.reason === "outside" ? t("detail.nameStaysInFile", { alias }) : undefined;
  });

  /** Saving the typed name writes the file: HA reloads the flow, a run in progress ends. */
  function isRenaming(): boolean {
    const read = state.value;
    const name = typed.value.trim();
    if (!read || read.status === "kept" || !name || name === entry.value.name) return false;
    return read.alias !== name;
  }
  const isAlignWanted = (): boolean => state.value?.status === "differs";

  // Always a hint, never a lock (question 6, rule "Prüfungen ohne Ist-Zustand")
  const { isRunning } = useRunningNote({
    entityId: () => entry.value.entityId,
    isWanted: () => FLOW_KINDS.includes(entry.value.kind) && (isRenaming() || isAlignWanted()),
    asksWhenWanted: true,
  });
  const runningNote = computed(() => {
    if (!isRunning.value) return undefined;
    if (isRenaming()) return t("detail.nameRunningRename");
    return isAlignWanted() ? t("detail.nameRunningAlign") : undefined;
  });

  async function align(): Promise<void> {
    const read = state.value;
    if (read?.status !== "differs" || read.alias === null || isAligning.value) return;
    const { entityId, name } = entry.value;
    isAligning.value = true;
    try {
      const { results, error } = await aligner.align([{ entityId, name, alias: read.alias }]);
      const result = results[0]?.result;
      if (error || result === "failed" || result === "notTried" || !result) {
        const fallback = t("errors.actionFailed");
        toasts.show({
          text: error ? messages.textFor({ error, fallback }) : fallback,
          tone: "error",
        });
      } else if (result === "changed" || result === "kept") {
        const key = result === "changed" ? "toast.nameAlignChanged" : "toast.nameAlignKept";
        toasts.show({ text: t(key), tone: "info" });
      } else {
        toasts.show({ text: t("toast.nameAligned", { name }) });
      }
    } finally {
      isAligning.value = false;
      await load();
    }
  }

  return { state, keptHint, runningNote, isAligning, align };
}
