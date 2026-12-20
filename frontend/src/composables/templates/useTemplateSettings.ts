import { computed, ref, toRaw, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { isEditableTemplateKind, type TemplateSettings } from "@/constants/templateHelpers";
import { isChangedInHa } from "@/services/api";
import { fetchTemplate, saveTemplate, type TemplateView } from "@/services/templateHelpersService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { isSameData } from "@/utils/drafts";
import { plainCopy } from "@/utils/plainCopy";
import { templateProblem } from "@/utils/templates/templateSettings";

/**
 * Loads and saves the settings of the open template helper for its "Einstellungen" tab (0.17 K4):
 * HA's view, the user's edited copy (kept in the drafts store across tabs and entries), and
 * "In HA speichern" with the note when HA changed meanwhile.
 */
export function useTemplateSettings({ entry }: { entry: Ref<Entry> }) {
  const { t } = useI18n();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const drafts = useDraftsStore();
  const loadOrder = useLoadOrderStore();

  /** The helper as HA has it, and the user's edited copy (editable kinds only). */
  const view = ref<TemplateView | null>(null);
  const draft = ref<TemplateSettings | null>(null);
  const isLoading = ref(false);
  const hasError = ref(false);
  const isSaving = ref(false);
  /** The helper the shown settings belong to; null while another one loads. */
  const loadedId = ref<string | null>(null);

  const editableKind = computed(() => {
    const kind = view.value?.kind;
    return view.value?.isEditable && kind && isEditableTemplateKind(kind) ? kind : null;
  });
  const isDirty = computed(
    () =>
      draft.value !== null && view.value !== null && !isSameData(draft.value, view.value.settings),
  );
  /** HA has other settings than when the edits started. */
  const hasRemoteChange = computed(() => {
    const kept = loadedId.value ? drafts.templates[loadedId.value] : undefined;
    if (!kept || !view.value) return false;

    return !isSameData(kept.base, view.value.settings);
  });
  /** A formula, unit or state class HA would refuse; named at once, like a helper's settings. */
  const problem = computed(() =>
    draft.value && editableKind.value
      ? templateProblem({ kind: editableKind.value, settings: draft.value })
      : null,
  );

  function fail(error: unknown): void {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }

  async function load(): Promise<void> {
    const entityId = entry.value.entityId;
    isLoading.value = true;
    hasError.value = false;

    try {
      // An answer asked before a save of this helper ended asks again: it may carry the old settings
      const loaded = await loadOrder.load({ entityId, fetch: () => fetchTemplate(entityId) });
      // Another entry may have been opened meanwhile.
      if (entityId !== entry.value.entityId) return;
      view.value = loaded;
      // Edits made before switching to another tab or entry come back.
      const kept = drafts.templates[entityId]?.value;
      draft.value = loaded.settings ? plainCopy(toRaw(kept) ?? loaded.settings) : null;
      loadedId.value = entityId;
    } catch {
      if (entityId === entry.value.entityId) hasError.value = true;
    } finally {
      if (entityId === entry.value.entityId) isLoading.value = false;
    }
  }

  async function save(): Promise<void> {
    if (!draft.value || problem.value) return;

    const { entityId, name } = entry.value;
    isSaving.value = true;
    const sending = drafts.sendTemplate(entityId);

    try {
      const settings = plainCopy(draft.value);
      // What the form shows as HA's; after the footer's note the user saves over it on purpose
      const base = view.value?.settings ?? undefined;
      const saved = await loadOrder.save({
        entityId,
        send: () => saveTemplate({ entityId, settings, base }),
      });
      const isEditedOn = sending.saved(saved.settings ?? settings);
      toasts.show({ text: t("helperSettings.saved", { name }) });
      // Saving takes a moment: another helper opened meanwhile never shows this one's answer
      if (entityId !== entry.value.entityId) return;
      view.value = saved;
      if (!isEditedOn) draft.value = saved.settings ? plainCopy(saved.settings) : null;
    } catch (error) {
      sending.failed();
      if (isChangedInHa(error)) {
        await showChangeInHa({ entityId, error });
        return;
      }
      fail(error);
    } finally {
      isSaving.value = false;
    }
  }

  /**
   * Someone changed the helper in HA since the form loaded it, and nothing was saved: HA's settings
   * become the saved ones, the edits stay, and the footer says so (`hasRemoteChange`) instead of a
   * toast; saving again overwrites them. Without HA's settings the refusal's own text says it
   * (0.17.0, Session 27).
   */
  async function showChangeInHa({
    entityId,
    error,
  }: {
    entityId: string;
    error: unknown;
  }): Promise<void> {
    try {
      const loaded = await loadOrder.load({ entityId, fetch: () => fetchTemplate(entityId) });
      if (entityId === entry.value.entityId) view.value = loaded;
    } catch {
      fail(error);
    }
  }

  function discard(): void {
    if (!view.value?.settings) return;
    draft.value = plainCopy(view.value.settings);
  }

  // Every edit goes into the drafts store, so it survives switching tabs and entries.
  watch(
    draft,
    (value) => {
      const saved = view.value?.settings;
      if (loadedId.value && saved && value)
        drafts.keepTemplate({ entityId: loadedId.value, saved, value });
    },
    { deep: true },
  );

  watch(
    () => entry.value.entityId,
    () => {
      loadedId.value = null;
      view.value = null;
      draft.value = null;
      void load();
    },
    { immediate: true },
  );

  return {
    view,
    draft,
    isLoading,
    hasError,
    isSaving,
    editableKind,
    isDirty,
    hasRemoteChange,
    problem,
    load,
    save,
    discard,
  };
}
