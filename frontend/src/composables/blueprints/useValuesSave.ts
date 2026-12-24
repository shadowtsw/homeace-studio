import { computed, ref, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { withoutEmptyValues } from "@/core/blueprints/import/selectors";
import type { Raw } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { isChangedInHa } from "@/services/api";
import {
  fetchBlueprintValues,
  saveBlueprintValues,
  type BlueprintFlowValues,
  type SavedValues,
} from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { useTracesStore } from "@/stores/tracesStore";
import { isSameData } from "@/utils/drafts";

type Options = {
  entityId: () => string;
  /** What HA has stored, with the blueprint it comes from; null while it loads. */
  stored: Ref<BlueprintFlowValues | null>;
  /** The values the tiles show: the draft's, else HA's. */
  values: ComputedRef<Raw>;
  recipe: ComputedRef<Recipe | null>;
  /** Marks what is still open; false holds the save back. */
  canSave: () => boolean;
  /** It stood still before saving: the toast then says it runs again. */
  isStill: () => boolean;
  /** Reads it anew, once "Wert eintragen …" moved it onto the newest version. */
  load: (entityId: string) => Promise<void>;
};

type SavedTextOptions = { saved: SavedValues; shown: BlueprintFlowValues; wasStill: boolean };

/**
 * "In HA speichern" of the values of an automation or script made from a blueprint (A4). It sends the
 * values the edits started from: when someone changed them in HA meanwhile (HA's editor, another
 * tab), nothing is saved, HA's values load quietly, the edits stay and the save line says
 * `save.remoteChanged` instead of a toast; saving again overwrites them on purpose. The same as
 * flows, helpers, groups and scenes (0.17.0, Session 27; here 0.17.3, Fund 65).
 */
export function useValuesSave(options: Options) {
  const { entityId, stored, values, recipe } = options;
  const { t } = useI18n();
  const drafts = useDraftsStore();
  const versions = useBlueprintVersionsStore();
  const blueprints = useBlueprintsStore();
  const loadOrder = useLoadOrderStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();
  const traces = useTracesStore();
  const isSaving = ref(false);

  /** HA has other values than when the edits started. */
  const hasRemoteChange = computed(() => {
    const kept = drafts.blueprintValues[entityId()];
    return (
      kept !== undefined && stored.value !== null && !isSameData(kept.base, stored.value.values)
    );
  });
  /** The save line's note for it, else null. */
  const remoteNote = computed(() => (hasRemoteChange.value ? t("save.remoteChanged") : null));

  async function save(): Promise<void> {
    const shown = stored.value;
    if (!options.canSave() || !shown) return;
    const id = entityId();
    const wasStill = options.isStill();
    const next = withoutEmptyValues({ values: values.value, inputs: recipe.value?.ingredients });
    // After the save line's note the user saves over HA's values on purpose
    const kept = drafts.blueprintValues[id];
    const base = hasRemoteChange.value || !kept ? shown.values : kept.base;
    // What is changed until HA answers stays a draft
    const sending = drafts.sendBlueprintValues(id);
    if (versions.fillingFor(id)) {
      // Saving the values for the newest version is what moves it onto that one; with the values the
      // edits started from, like a save of values (rest of Fund 65)
      const send = () => versions.finishFilling(next, base);
      try {
        if (!(await loadOrder.save({ entityId: id, send }))) return sending.failed();
      } catch (error) {
        sending.failed();
        if (isChangedInHa(error)) return showChangeInHa(id, error);
        return showError(error, "blueprints.versions.moveFailed");
      }
      sending.saved(next);
      // The page shows the new values before HA reloaded the flow: no old run on them meanwhile
      traces.noteValuesSaved(id);
      if (id !== entityId()) return;
      stored.value = null;
      return options.load(id);
    }
    isSaving.value = true;
    try {
      const saved = await loadOrder.save({
        entityId: id,
        send: () => saveBlueprintValues({ entityId: id, values: next, base }),
      });
      sending.saved(next);
      traces.noteValuesSaved(id);
      // Another entry opened meanwhile keeps its own; one opened again loads what is saved
      if (id === entityId() && stored.value)
        stored.value = { ...stored.value, path: saved.path, values: next };
      toasts.show({ text: savedText({ saved, shown, wasStill }) });
    } catch (error) {
      sending.failed();
      if (isChangedInHa(error)) await showChangeInHa(id, error);
      else showError(error);
    } finally {
      isSaving.value = false;
    }
  }

  /** HA's values become the stored ones, the edits stay; without them the refusal's text says it. */
  async function showChangeInHa(id: string, error: unknown): Promise<void> {
    try {
      const answer = await loadOrder.load({ entityId: id, fetch: () => fetchBlueprintValues(id) });
      if (id !== entityId()) return;
      stored.value = answer;
      await blueprints.read({ domain: answer.domain, path: answer.path });
    } catch {
      showError(error);
    }
  }

  /**
   * A version saved in another tab meanwhile moved it onto a frozen copy, and the values waited and
   * landed there: the toast names the version (Fund 81), else "In HA gespeichert." as before.
   */
  function savedText({ saved, shown, wasStill }: SavedTextOptions): string {
    if (saved.path !== shown.path && saved.version !== null) {
      return t("blueprints.values.savedOnVersion", { number: saved.version });
    }
    return wasStill ? t("blueprints.values.awake") : t("blueprints.values.saved");
  }

  function showError(error: unknown, fallback = "errors.actionFailed"): void {
    toasts.show({ text: messages.textFor({ error, fallback: t(fallback) }), tone: "error" });
  }

  return { isSaving, remoteNote, save };
}
