import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAlignNames } from "@/composables/actions/useAlignNames";
import { useRunningNote } from "@/composables/blueprints/useRunningNote";
import { FLOW_KINDS } from "@/constants/entries";
import { fetchNameInFile, type NameInFileState } from "@/services/entriesService";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { isSameTrimmed } from "@/utils/text";

export type NameInFile = {
  /** Null until read (also while another entry is read), and for entries without a registry entry. */
  state: Ref<NameInFileState | null>;
  /** The line of the entry before left its place: it stays empty until this entry is read. */
  keepsPlace: Ref<boolean>;
  /** Why renaming leaves the name in the file, for the field's hint; undefined when it does not. */
  keptHint: ComputedRef<string | undefined>;
  /** "Läuft gerade: …" while the flow runs and saving the name or "Angleichen" would end it. */
  runningNote: ComputedRef<string | undefined>;
  isAligning: Ref<boolean>;
  /** "Angleichen": writes the entry's name into its file. */
  align: () => Promise<void>;
};

/** Why "Angleichen" wrote nothing, for the toast; any other reason: name or file changed meanwhile. */
const NOT_WRITTEN_TOAST: Partial<Record<string, string>> = {
  kept: "toast.nameAlignKept",
  noVersion: "toast.nameAlignNoVersion",
};

/**
 * The name a file keeps that HomeAce cannot write, for the hint before and the toast after a rename;
 * null when none is known. From YAML, HA may have loaded no name (a helper without `name`): none is
 * claimed then.
 */
export function keptName(read: NameInFileState, entryName: string): string | null {
  return read.reason === "yaml" ? read.alias : (read.alias ?? entryName);
}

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
  const keepsPlace = ref(false);
  let readFor: string | null = null;
  let asked = 0;

  async function load(): Promise<void> {
    const { entityId, isInRegistry } = entry.value;
    const turn = ++asked;
    if (entityId !== readFor) {
      // What was read belongs to the entry before and must never stand under this name (Session
      // 151 Fund 2). Its line leaves an empty place until the answer, so the fields below jump once
      // at most, not twice.
      keepsPlace.value = isInRegistry && state.value?.status === "differs";
      state.value = null;
      readFor = entityId;
    }
    if (!isInRegistry) return;
    const read = await fetchNameInFile(entityId).catch(() => null);
    // Only the answer to the last question counts, whatever order they arrive in
    if (turn !== asked) return;
    state.value = read;
    keepsPlace.value = false;
  }

  watch(() => [entry.value.entityId, entry.value.name], load, { immediate: true });

  /** Where HomeAce cannot write the file: a flow elsewhere, and a scene or helper from YAML. */
  const keptHint = computed(() => {
    const read = state.value;
    if (read?.status !== "kept") return undefined;
    const alias = keptName(read, entry.value.name);
    if (alias === null) return undefined;
    if (read.reason === "number") return t("detail.nameStaysInFileNumber", { alias });
    if (read.reason === "yaml") return t("detail.nameStaysInYaml", { alias });
    return read.reason === "outside" ? t("detail.nameStaysInFile", { alias }) : undefined;
  });

  /** Saving the typed name writes the file: HA reloads the flow, a run in progress ends. */
  function isRenaming(): boolean {
    const read = state.value;
    const name = typed.value.trim();
    if (!read || read.status === "kept" || !name) return false;
    if (isSameTrimmed(name, entry.value.name)) return false;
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
      } else if (result !== "written") {
        // `same`: the file says the name already (aligned elsewhere meanwhile), nothing was written
        toasts.show({
          text: t(NOT_WRITTEN_TOAST[result] ?? "toast.nameAlignChanged"),
          tone: "info",
        });
      } else {
        toasts.show({ text: t("toast.nameAligned", { name }) });
      }
    } finally {
      isAligning.value = false;
      await load();
    }
  }

  return { state, keepsPlace, keptHint, runningNote, isAligning, align };
}
