import { computed, ref, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SavingIds } from "@/composables/forms/useSavingIds";
import { saveScene, type SceneView } from "@/services/scenesService";
import { useDraftsStore, type SceneEntities } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useVersionsStore } from "@/stores/versionsStore";
import type { SentDraft } from "@/utils/drafts";
import { holdId } from "@/utils/heldIds";

import { valuesOf } from "./useSceneDraft";

/** With automatic saving on, a scene is saved this long after the last edit. */
const AUTO_SAVE_DELAY_MS = 1000;

type SceneAutoSaveOptions = {
  /** The scene the shown values belong to; null while another one loads. */
  loadedId: Ref<string | null>;
  /** What HA has saved, and whether the editor differs from it. */
  saved: Ref<SceneEntities>;
  isDirty: Readonly<Ref<boolean>>;
  /** HA has other values than when the edits began: only a click may save over them (Fund 128). */
  hasRemoteChange: Readonly<Ref<boolean>>;
  /** Shared with saving by hand, so two saves of a scene never run at once. */
  saving: SavingIds;
  isEditable: () => boolean;
  /** Too many devices to save (useSceneLimit): the normal footer says why, nothing saves. */
  isTooBig: () => boolean;
  /** What the scene sets now, in row order. */
  entities: () => SceneEntities;
  /** Saves what the scene sets now and takes over what HA saved; edits made meanwhile stay. */
  send: (entityId: string) => Promise<void>;
  /** Shows HA's answer; what was edited while it saved stays (`sending` knows). */
  showAnswer: (options: { sending: SentDraft<SceneEntities>; result: SceneView }) => void;
  nameOfScene: () => string;
  /** After "Alles rückgängig" of the scene of that name: a running preview shows it, and a toast. */
  onUndone: (name: string) => void;
  /** Nothing saved: the footer or a message says why. Null: the scene is gone meanwhile. */
  refused: (options: { entityId: string | null; error: unknown }) => Promise<void>;
};

/**
 * "Szenen automatisch speichern" (gear menu, off by default): saves ~1 s after the last edit,
 * without a toast; the footer tells the state. "Alles rückgängig" goes back to how the scene was
 * before its first automatic save, also in HA.
 */
export function useSceneAutoSave(options: SceneAutoSaveOptions) {
  const { loadedId, saved, isDirty, hasRemoteChange, saving, isEditable, isTooBig, entities } =
    options;
  const { send, showAnswer, nameOfScene, onUndone, refused } = options;
  const { locale } = useI18n();
  const drafts = useDraftsStore();
  const versions = useVersionsStore();
  const settings = useSettingsStore();
  const loadOrder = useLoadOrderStore();

  /** A failed automatic save falls back to the normal footer, so the edits are not left hanging. */
  const hasFailed = ref(false);
  const isAutoSave = computed(
    () => settings.isSceneAutoSave && !hasFailed.value && !hasRemoteChange.value && !isTooBig(),
  );
  /** "Alles rückgängig" of this scene: how it was before its first automatic save. */
  const undo = computed(() =>
    drafts.sceneUndo && drafts.sceneUndo.entityId === loadedId.value ? drafts.sceneUndo : null,
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The editor closed: what is still to save goes without waiting for further edits. */
  let isLeaving = false;

  function schedule(): void {
    clearTimeout(timer);
    timer = setTimeout(() => void autoSave(), AUTO_SAVE_DELAY_MS);
  }

  function cancel(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  async function autoSave(): Promise<void> {
    // Nothing to save, or a save still running: try again later
    cancel();
    const entityId = loadedId.value;
    // Asked again: HA's change may have come since the edit
    if (!entityId || !isDirty.value || !isAutoSave.value) return;
    if (saving.isSaving.value) {
      schedule();
      return;
    }

    // Save what the scene sets now, remember how it was for "Alles rückgängig"
    const before = saved.value;
    saving.start(entityId);
    const own = holdId(entityId);

    try {
      await send(entityId);
      const savedAt = new Date().toLocaleTimeString(locale.value, {
        hour: "2-digit",
        minute: "2-digit",
      });
      const savedId = own.now();
      if (savedId) drafts.noteAutoSave({ entityId: savedId, before, savedAt });
      if (savedId) void versions.noteSaved(savedId);
    } catch (error) {
      // The normal footer takes over, with the note when the scene changed in HA. The scene opened
      // meanwhile goes on saving by itself
      if (loadedId.value === own.now()) hasFailed.value = true;
      await refused({ entityId: own.now(), error });
      return;
    } finally {
      own.release();
      saving.end(entityId);
    }

    // Edited further while saving: those edits follow, also when the scene was renamed meanwhile
    const now = own.now();
    const hasNewerEdits = isAutoSave.value && isDirty.value && loadedId.value === now;
    if (hasNewerEdits && isLeaving) void autoSave();
    else if (hasNewerEdits) schedule();
    // `isAutoSave` is about the scene shown now, not about the one left
    else if (settings.isSceneAutoSave && now && loadedId.value !== now) void saveKept(now);
  }

  /**
   * Another scene opened while this one saved, with edits made meanwhile: they wait as a draft
   * (0.17.3, Fund 67). The editor shows the other scene now, so they go from the draft, and the
   * list loses its dot. A refusal leaves the draft as it is: nothing is lost, the dot stays, and a
   * message names the scene.
   */
  async function saveKept(entityId: string): Promise<void> {
    const kept = drafts.scenes[entityId];
    if (!kept || kept.isSending) return;

    const sending = drafts.sendScene(entityId);
    try {
      const result = await loadOrder.save({
        entityId,
        send: () => saveScene({ entityId, entities: kept.value, base: kept.base }),
      });
      sending.saved(valuesOf(result));
      void versions.noteSaved(sending.entityId() ?? entityId);
    } catch (error) {
      sending.failed();
      await refused({ entityId: sending.entityId(), error });
    }
  }

  /**
   * Leaving with an edit still waiting: it is saved right away, or right after the save that runs,
   * so opening the scene again waits for both (`loadOrderStore`).
   */
  function flush(): void {
    if (timer === undefined) return;

    isLeaving = true;
    void autoSave();
  }

  /** Another scene opens: a failed save or leaving the one before does not count here. */
  function reset(): void {
    hasFailed.value = false;
    isLeaving = false;
  }

  /** Back to how the scene was when it was opened, however many saves there were. */
  async function undoAll(): Promise<void> {
    const entityId = loadedId.value;
    const base = undo.value?.base;
    if (!entityId || !base) return;
    // What the editor shows as HA's: changed in HA meanwhile, nothing is undone
    const shown = saved.value;
    // Another scene may be open once HA answers: the message is about this one
    const name = nameOfScene();

    // A waiting automatic save would undo the undo
    cancel();
    saving.start(entityId);
    // What is edited until HA answers stays (0.17.3, Fund 63; like saving by hand)
    const sending = drafts.sendScene(entityId);

    try {
      // Save the old state in HA, start over without undo
      const result = await loadOrder.save({
        entityId,
        send: () => saveScene({ entityId, entities: base, base: shown }),
      });
      drafts.forgetUndo();
      showAnswer({ sending, result });
      void versions.noteSaved(sending.entityId() ?? entityId);
      onUndone(name);
    } catch (error) {
      sending.failed();
      await refused({ entityId: sending.entityId(), error });
    } finally {
      saving.end(entityId);
    }
  }

  // Every edit (or switching the setting on) starts the wait again.
  watch([isAutoSave, () => JSON.stringify(entities())], () => {
    const shouldSave = isAutoSave.value && isDirty.value && isEditable();

    if (shouldSave) schedule();
    else cancel();
  });

  return { isAutoSave, undo, flush, reset, undoAll };
}
