import { useDocumentVisibility } from "@vueuse/core";
import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useOwnChangeText } from "@/composables/blueprints/useOwnChangeText";
import { useVersionLines } from "@/composables/versions/useVersionLines";
import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { ApiError } from "@/services/api";
import { fetchRunning, type BlueprintListRow, type UpdatePlan } from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import {
  fileChanges,
  identityChanges,
  modeOf,
  ownChanges,
  type FileChange,
} from "@/utils/blueprints/ownChanges";
import { ingredientLines, namedFlow, placeNamesOf } from "@/utils/blueprints/recipeVersionLines";
import { alignLines, type VersionLine } from "@/utils/versions/compareLines";
import {
  isBehind,
  planNotices,
  sameNotices,
  targetRows,
  type PlanNotice,
  type TargetRow,
} from "@/utils/blueprints/versionTargets";

/** The page's visibility when the owner comes back to the tab. */
const VISIBLE = "visible";
/** After the last change, what saving would do is asked again (S14: said before saving). */
const PREVIEW_DELAY = 800;
const DROP_CHANGED = "BLUEPRINT_VERSIONS_DROP_CHANGED";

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
  const domain = computed(() => ownDraft.value?.recipe.domain ?? "automation");
  const { linesFor } = useVersionLines({
    entry: computed(() => ({ kind: domain.value, entityId: "" })),
  });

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

  /** Everything the plan has to say before saving the draft. */
  function noticesOf(plan: UpdatePlan | null): PlanNotice[] {
    return planNotices({ plan, t, baseHash: ownDraft.value?.baseHash ?? null });
  }
  /**
   * Notices above the save line: the one about the outside change only when no dialog asks; "changed
   * meanwhile" is the save line's own note, as in the other editors.
   */
  function footerNoticesOf(plan: UpdatePlan | null): PlanNotice[] {
    return noticesOf(plan).filter(
      (notice) =>
        notice.kind !== "behind" && (notice.kind !== "outside" || mainUsers.value.length === 0),
    );
  }
  const footerNotices = computed(() => footerNoticesOf(preview.value));
  /**
   * The file holds another state than the draft started from (changed outside, or saved in a
   * second tab): the save line says "Inzwischen in Home Assistant geändert …" before the click.
   */
  const hasRemoteChange = computed(() =>
    isBehind({ plan: preview.value, baseHash: ownDraft.value?.baseHash ?? null }),
  );

  /** A recipe as compare lines (as the tab "Versionen" compares), its mode always named. */
  function recipeLines(recipe: Recipe): VersionLine[] {
    const words = {
      title: t("blueprints.versions.compare.ingredient"),
      required: t("blueprints.window.required"),
      optional: (fallback: string) => t("blueprints.versions.compare.optional", { fallback }),
    };
    const valueText = (value: unknown): string => {
      if (value === undefined || value === null || value === "")
        return t("blueprints.card.nothing");
      return typeof value === "object" ? JSON.stringify(value) : String(value);
    };
    const flow = { ...namedFlow(recipe), mode: modeOf(recipe.flow) };
    return [
      ...linesFor(flow, { names: placeNamesOf(recipe) }),
      ...ingredientLines(recipe, { words, valueText }),
    ];
  }

  function fileChangeText(change: FileChange): string {
    if (change.kind === "changed") {
      const { title, from, to } = change;
      return t("blueprints.versions.target.changedLine", { title, from, to });
    }
    const key = change.kind === "added" ? "addedLine" : "removedLine";
    return t(`blueprints.versions.target.${key}`, { title: change.title, text: change.text });
  }

  /**
   * What saving changes against the file now, when the draft started from an older state (R36-1:
   * "Helligkeit 45 % → 30 %" for what the file had changed outside): the card "Identität", then the
   * lines of the compare view. Null while the draft is based on what the file holds.
   */
  function changesAgainstFile(plan: UpdatePlan | null): string[] | null {
    const draft = ownDraft.value;
    if (!draft || !plan?.currentRecipe || !isBehind({ plan, baseHash: draft.baseHash })) {
      return null;
    }
    const now = plan.currentRecipe;
    const rows = alignLines({ older: recipeLines(now), newer: recipeLines(draft.recipe) });
    return [
      ...identityChanges(now, draft.recipe).map(changeText),
      ...fileChanges(rows).map(fileChangeText),
    ];
  }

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
  onScopeDispose(() => clearTimeout(previewTimer));

  // Back on the tab (HA's file editor or a second tab may have saved meanwhile): ask again, so the
  // save line says it before the click. HA tells nothing live when a blueprint file changes.
  const visibility = useDocumentVisibility();
  watch(visibility, (current) => {
    if (current !== VISIBLE || !ownDraft.value?.target || !own.isDirty(ownDraft.value)) return;
    void refreshPreview().catch(() => undefined);
  });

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
      preview.value = plan;
      if (!sameNotices(shown, noticesOf(plan))) return;
      await saveDraft([], plan.dropping);
      return;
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
      const [plan, running] = await Promise.all([refreshPreview(), fetchRunning(mainUsers.value)]);
      if (!saving.value || !plan) return;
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
    hasRemoteChange,
    askSave,
    saveDraft,
  };
}
