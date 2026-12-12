import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useOwnChangeText } from "@/composables/blueprints/useOwnChangeText";
import { ownSourceUrl } from "@/core/blueprints/identity";
import { ApiError } from "@/services/api";
import { fetchRunning, type BlueprintListRow, type UpdatePlan } from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import { ownChanges } from "@/utils/blueprints/ownChanges";
import {
  planNotices,
  sameNotices,
  targetRows,
  type PlanNotice,
  type TargetRow,
} from "@/utils/blueprints/versionTargets";

/** After the last change, what saving would do is asked again (S14: said before saving). */
const PREVIEW_DELAY = 800;
const DROP_CHANGED = "BLUEPRINT_VERSIONS_DROP_CHANGED";

/**
 * The dialog "Für welche Automationen soll Version N gelten?"; rows null while the plan loads.
 * `from`: the version the others keep; `dropping`: what saving may drop (`allowDrop`).
 */
export type OwnSaving = {
  number: number;
  from: number;
  rows: TargetRow[] | null;
  notices: PlanNotice[];
  dropping: number[];
};

export type OwnSaveOptions = {
  /** The draft of the own blueprint shown; null for one that is only looked at. */
  ownDraft: ComputedRef<OwnDraft | null>;
  row: ComputedRef<BlueprintListRow | null>;
  /** The version the main file holds now. */
  currentNumber: ComputedRef<number>;
  /** The marked ingredient; nothing stays marked after saving. */
  marked: Ref<string | null>;
};

/**
 * Saving an own blueprint in BlueprintDetail (0.17 scene E, package 6): the save line's words,
 * what saving would do asked a moment after the last change (notices above the save line), the
 * dialog for which automations get the new version, and the save itself.
 */
export function useOwnSave({ ownDraft, row, currentNumber, marked }: OwnSaveOptions) {
  const { t } = useI18n();
  const own = useOwnBlueprintStore();
  const versions = useBlueprintVersionsStore();
  const checkup = useCheckupStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();
  const changeText = useOwnChangeText();

  const saving = ref<OwnSaving | null>(null);
  /** What saving the draft would do, asked while it has changes; null before the first answer. */
  const preview = ref<UpdatePlan | null>(null);
  /** Saving without the dialog asks first; the save line is busy meanwhile. */
  const isPlanning = ref(false);

  const changes = computed(() => (ownDraft.value ? ownChanges(ownDraft.value) : []));
  /** The save line's words; a version brought back says so first ("Version 2 zurückgeholt"). */
  const noteWords = computed(() => {
    const restored = ownDraft.value?.restoredFrom;
    const words = changes.value.map(changeText);
    return restored ? [t("blueprints.versions.restored", { number: restored }), ...words] : words;
  });
  /** The note saving sends; asking what saving would do sends the same (it counts towards the size). */
  const noteText = computed(() => noteWords.value.join(", "));
  const changesNote = computed(() => {
    const words = noteWords.value;
    return words.length > 2 ? `${words.slice(0, 2).join(", ")} …` : words.join(", ");
  });
  const saveLabel = computed(() => {
    const count = changes.value.length;
    return count > 0 || !ownDraft.value?.restoredFrom
      ? t("blueprints.own.changes", { count }, count)
      : t("blueprints.versions.restored", { number: ownDraft.value.restoredFrom });
  });
  const blockedBy = computed(() => {
    const count = ownDraft.value?.missing.length ?? 0;
    if (count > 0) return t("blueprints.own.blockedMissing", { count }, count);
    return ownDraft.value && ownSourceUrl(ownDraft.value.recipe.sourceUrl) === null
      ? t("blueprints.own.sourceInvalid")
      : null;
  });

  /** Automations on the main file; those on older versions are not touched by saving. */
  const mainUsers = computed(() => {
    const older = new Set((row.value?.older ?? []).map((item) => item.entityId));
    return (row.value?.users ?? []).filter((entityId) => !older.has(entityId));
  });

  /** Notices above the save line; the one about the outside change only when no dialog asks. */
  function footerNoticesOf(plan: UpdatePlan | null): PlanNotice[] {
    return planNotices({ plan, t }).filter(
      (notice) => notice.kind !== "outside" || mainUsers.value.length === 0,
    );
  }
  const footerNotices = computed(() => footerNoticesOf(preview.value));

  // While the draft has changes, ask what saving would do, a moment after the last change
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewAsked = 0;
  watch(
    () => [ownDraft.value?.recipe, noteText.value, ownDraft.value && own.isDirty(ownDraft.value)],
    () => {
      clearTimeout(previewTimer);
      if (!ownDraft.value?.target || !own.isDirty(ownDraft.value)) {
        previewAsked += 1;
        preview.value = null;
        return;
      }
      previewTimer = setTimeout(() => void refreshPreview().catch(() => undefined), PREVIEW_DELAY);
    },
    { deep: true, immediate: true },
  );
  onBeforeUnmount(() => clearTimeout(previewTimer));

  /** The newest answer wins; a failure keeps the last one (saving asks again anyway). */
  async function refreshPreview(): Promise<UpdatePlan | null> {
    const draft = ownDraft.value;
    if (!draft?.target) return null;
    const asked = ++previewAsked;
    const plan = await own.plan(draft, noteText.value);
    if (asked === previewAsked) preview.value = plan;
    return plan;
  }

  /**
   * Saving the next version. While automations run on it, the dialog asks which of them get it;
   * the others stay on the version so far (its frozen copy). Without the dialog, something new to
   * say (the file changed outside, versions that drop) shows above the save line first; the next
   * click saves.
   */
  async function askSave(): Promise<void> {
    const draft = ownDraft.value;
    const current = row.value;
    if (!draft?.target || !current) return;
    if (mainUsers.value.length === 0) {
      const shown = footerNotices.value;
      isPlanning.value = true;
      let plan: UpdatePlan | null;
      try {
        plan = await refreshPreview();
      } catch (error) {
        toasts.show({
          text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
          tone: "error",
        });
        return;
      } finally {
        isPlanning.value = false;
      }
      if (!plan) return;
      // Something the owner has not seen yet: it shows above the save line, the next click saves
      preview.value = plan;
      if (!sameNotices(shown, footerNoticesOf(plan))) return;
      await saveDraft([], plan.dropping);
      return;
    }
    const known = preview.value;
    const number = known?.next ?? currentNumber.value + 1;
    saving.value = {
      number,
      from: known?.outside ?? currentNumber.value,
      rows: null,
      notices: planNotices({ plan: known, t }),
      dropping: known?.dropping ?? [],
    };
    try {
      const [plan, running] = await Promise.all([refreshPreview(), fetchRunning(mainUsers.value)]);
      if (!saving.value || !plan) return;
      const from = plan.outside ?? currentNumber.value;
      saving.value = {
        number: plan.next,
        from,
        rows: targetRows({
          plan: plan.rows.map((item) => ({ ...item, number: from })),
          next: draft.recipe,
          before: () => draft.base,
          running: new Set(running),
        }),
        notices: planNotices({ plan, t }),
        dropping: plan.dropping,
      };
    } catch (error) {
      saving.value = null;
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
        tone: "error",
      });
    }
  }

  /**
   * `picked`: the automations that run the new version; all others stay on the version so far.
   * `allowDrop`: the versions the owner was told drop out; saving drops no other one.
   */
  async function saveDraft(picked: string[], allowDrop: number[]): Promise<void> {
    const draft = ownDraft.value;
    const current = row.value;
    if (!draft || !current) return;
    const chosen = new Set(picked);
    const stayOn = mainUsers.value.filter((entityId) => !chosen.has(entityId));
    try {
      await own.save(draft, { stayOn, note: noteText.value, allowDrop });
      saving.value = null;
      marked.value = null;
      toasts.show({
        text:
          stayOn.length > 0
            ? t("blueprints.versions.savedStay", { count: stayOn.length }, stayOn.length)
            : t("blueprints.own.saved"),
      });
      await Promise.all([versions.load(current), checkup.load()]);
    } catch (error) {
      saving.value = null;
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
        tone: "error",
      });
      // Something else would drop now: the line above the save button shows it before the next try
      if (error instanceof ApiError && error.messageId === DROP_CHANGED) {
        void refreshPreview().catch(() => undefined);
      }
    }
  }

  return {
    saving,
    isPlanning,
    noteWords,
    changesNote,
    saveLabel,
    blockedBy,
    footerNotices,
    askSave,
    saveDraft,
  };
}
