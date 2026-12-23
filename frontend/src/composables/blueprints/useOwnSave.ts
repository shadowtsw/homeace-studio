import { useDocumentVisibility } from "@vueuse/core";
import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useFileChanges } from "@/composables/blueprints/useFileChanges";
import { useOwnBlocked } from "@/composables/blueprints/useOwnBlocked";
import { useOwnChangeWords } from "@/composables/blueprints/useOwnChangeWords";
import { fetchRunning, type BlueprintListRow } from "@/services/blueprintsService";
import type { UpdatePlan } from "@/types/ownPlan";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import {
  changedSincePlan,
  footerNoticesOf,
  isBehind,
  isUnchanged,
  planNotices,
  saysUnreadable,
  sameNotices,
  type PlanNotice,
} from "@/utils/blueprints/planNotices";
import { targetRows, type TargetRow } from "@/utils/blueprints/versionTargets";

/** The page's visibility when the owner comes back to the tab. */
const VISIBLE = "visible";
/** After the last change, what saving would do is asked again (S14: said before saving). */
const PREVIEW_DELAY = 800;

/**
 * The dialog "Für welche Automationen soll Version N gelten?"; rows null while the plan loads.
 * `from`: the version the others keep; `dropping`: what saving may drop (`allowDrop`);
 * `changes`: what saving changes against the file now, when it moved on since the draft started
 * (R36-1), else null (the save line's words).
 */
export type OwnSaving = {
  number: number;
  from: number;
  changes: string[] | null;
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
  /** The marked ingredient: the click on save takes the mark off, what is marked since stays. */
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
  const { changesAgainstFile } = useFileChanges(ownDraft);

  const saving = ref<OwnSaving | null>(null);
  const baseHash = computed(() => ownDraft.value?.baseHash ?? null);
  /** The newest answer, with the file's state the draft was based on when it was asked. */
  const answer = ref<{ plan: UpdatePlan; baseHash: string | null } | null>(null);
  /**
   * What saving the draft would do, asked while it has changes; null before the first answer. One
   * asked before the draft's own save knows the file from before it: it says nothing any more, or
   * the own save would look like a change by others (0.17.1, counter-review finding 3).
   */
  const preview = computed(() =>
    answer.value && answer.value.baseHash === baseHash.value ? answer.value.plan : null,
  );
  /** Saving without the dialog asks first; the save line is busy meanwhile. */
  const isPlanning = ref(false);

  const { noteWords, noteText, changesNote, changesLabel } = useOwnChangeWords(ownDraft);
  const blockedBy = useOwnBlocked(ownDraft, preview);

  /** Automations on the main file; those on older versions are not touched by saving. */
  const mainUsers = computed(() => {
    const older = new Set((row.value?.older ?? []).map((item) => item.entityId));
    return (row.value?.users ?? []).filter((entityId) => !older.has(entityId));
  });

  /** Everything the plan has to say before saving the draft. */
  function noticesOf(plan: UpdatePlan | null): PlanNotice[] {
    return planNotices({ plan, t, baseHash: baseHash.value });
  }
  const footerNotices = computed(() =>
    footerNoticesOf({ notices: noticesOf(preview.value), hasDialog: mainUsers.value.length > 0 }),
  );
  /**
   * The file holds another state than the draft started from (changed outside, or saved in a
   * second tab): the save line says "Inzwischen in Home Assistant geändert …" before the click.
   */
  const hasRemoteChange = computed(() =>
    isBehind({ plan: preview.value, baseHash: baseHash.value }),
  );

  // While the draft has changes, ask what saving would do, a moment after the last change; not while
  // it is being saved (the file is between two states), but once that ended
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewAsked = 0;
  watch(
    () => [
      ownDraft.value?.recipe,
      noteText.value,
      ownDraft.value && own.isDirty(ownDraft.value),
      own.isSaving,
    ],
    () => {
      clearTimeout(previewTimer);
      if (own.isSaving) return;
      if (!ownDraft.value?.target || !own.isDirty(ownDraft.value)) {
        previewAsked += 1;
        answer.value = null;
        return;
      }
      previewTimer = setTimeout(() => void refreshPreview().catch(() => undefined), PREVIEW_DELAY);
    },
    { deep: true, immediate: true },
  );
  onScopeDispose(() => clearTimeout(previewTimer));

  // Back on the tab (HA's file editor or a second tab may have saved meanwhile): ask again, so the
  // save line says it before the click. HA tells nothing live when a blueprint file changes.
  const visibility = useDocumentVisibility();
  watch(visibility, (current) => {
    if (current !== VISIBLE || !ownDraft.value?.target || !own.isDirty(ownDraft.value)) return;
    void refreshPreview().catch(() => undefined);
  });

  /**
   * The newest answer wins; a failure keeps the last one (saving asks again anyway). `checkFlows`:
   * HA says of each automation whether it would load it, for the dialog (0.17.2, Fund 74).
   */
  async function refreshPreview(checkFlows = false): Promise<UpdatePlan | null> {
    const draft = ownDraft.value;
    if (!draft?.target) return null;
    const asked = ++previewAsked;
    const base = baseHash.value;
    const plan = await own.plan(draft, noteText.value, checkFlows);
    if (asked === previewAsked && !own.isSaving) answer.value = plan && { plan, baseHash: base };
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
    marked.value = null;
    if (mainUsers.value.length === 0 || isUnchanged(preview.value)) {
      const shown = noticesOf(preview.value);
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
      answer.value = { plan, baseHash: baseHash.value };
      // A trigger reads a name HA does not know there: the save line says so (Fund 86)
      if (plan.unknownName) return;
      // Unless one runs on it now (moved there in a second tab): then the dialog asks (review, 5);
      // the same save again moves nobody, so there is nothing to ask (Fund 3)
      if (plan.rows.length === 0 || isUnchanged(plan)) {
        if (sameNotices(shown, noticesOf(plan))) await saveDraft([], plan.dropping);
        return;
      }
    }
    const known = preview.value;
    const number = known?.next ?? currentNumber.value + 1;
    saving.value = {
      number,
      from: known?.current ?? currentNumber.value,
      changes: changesAgainstFile(known),
      rows: null,
      notices: noticesOf(known),
      dropping: known?.dropping ?? [],
    };
    try {
      await readDialog(draft);
    } catch (error) {
      saving.value = null;
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
        tone: "error",
      });
    }
  }

  /**
   * The open dialog's rows from the file as it is now, not the list read earlier (review 16.12.,
   * finding 5). Also after a refused save: the dialog stays and keeps its ticks (`useTargetPicks`).
   */
  async function readDialog(draft: OwnDraft): Promise<void> {
    const plan = await refreshPreview(true);
    const running = plan ? await fetchRunning(plan.rows.map((item) => item.entityId)) : [];
    if (!saving.value || !plan) return;
    // No dialog, the save line says why: a name HA does not know (Fund 86), the same save (Fund 3)
    if (plan.unknownName || isUnchanged(plan)) {
      saving.value = null;
      return;
    }
    // The version the file holds now, not the one the draft started from (R36-2)
    const from = plan.current;
    saving.value = {
      number: plan.next,
      from,
      changes: changesAgainstFile(plan),
      rows: targetRows({
        plan: plan.rows.map((item) => ({ ...item, number: from })),
        next: draft.recipe,
        before: () => plan.currentRecipe ?? draft.base,
        running: new Set(running),
      }),
      notices: noticesOf(plan),
      dropping: plan.dropping,
    };
  }

  /**
   * `picked`: the automations that run the new version; all others stay on the version so far.
   * `allowDrop`: the versions the owner was told drop out; saving drops no other one. After a
   * failure the dialog stays open as it is, a second click saves again (Session 146, point 3).
   */
  async function saveDraft(picked: string[], allowDrop: number[]): Promise<void> {
    const draft = ownDraft.value;
    const current = row.value;
    // Who stays: the dialog's rows, never the list read earlier; none before they are there
    const rows = saving.value ? saving.value.rows : [];
    if (!draft || !current || rows === null) return;
    const stayOn = rows
      .map((item) => item.entityId)
      .filter((entityId) => !picked.includes(entityId));
    try {
      // What the dialog said, never a preview read after it (counter-review G7)
      const allowUnreadable = saysUnreadable(saving.value?.notices ?? noticesOf(preview.value));
      const options = { stayOn, note: noteText.value, allowDrop, allowUnreadable };
      const unchanged = await own.save(draft, options);
      saving.value = null;
      toasts.show({ text: savedText(stayOn.length, unchanged) });
      await Promise.all([versions.load(current), checkup.load()]);
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
        tone: "error",
      });
      // Changed since the plan (other versions drop, one moved onto the file): asked again before
      // the next try, into the dialog when it is open
      if (changedSincePlan(error)) {
        void (saving.value ? readDialog(draft) : refreshPreview()).catch(() => undefined);
      }
    }
  }

  /** After saving: who stays, or that the newest version holds it already (the same save again). */
  function savedText(staying: number, unchanged: number | null): string {
    if (unchanged !== null) return t("blueprints.own.savedUnchanged", { number: unchanged });
    if (staying === 0) return t("blueprints.own.saved");
    return t("blueprints.versions.savedStay", { count: staying }, staying);
  }

  return {
    saving,
    isPlanning,
    noteWords,
    changesNote,
    saveLabel: changesLabel,
    blockedBy,
    footerNotices,
    hasRemoteChange,
    askSave,
    saveDraft,
  };
}
