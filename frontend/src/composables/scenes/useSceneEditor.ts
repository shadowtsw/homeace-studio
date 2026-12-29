import { computed, onBeforeUnmount, reactive, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useSaveRefusal } from "@/composables/forms/useSaveRefusal";
import { fetchSceneDevice } from "@/services/scenesService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { useVersionsStore } from "@/stores/versionsStore";
import type { Entry } from "@/types/entry";
import { isSameThing } from "@/utils/entries/listChanges";
import { holdId } from "@/utils/heldIds";
import type { SceneValue } from "@/utils/sceneValues";

import { useSceneAutoSave } from "./useSceneAutoSave";
import { useSceneDraft } from "./useSceneDraft";
import { useSceneEntityDrop } from "./useSceneEntityDrop";
import { useSceneLimit } from "./useSceneLimit";
import { useScenePreview } from "./useScenePreview";

/**
 * Everything the scene editor does: the draft, the preview on the devices, automatic saving,
 * devices dropped from the list, and the edits. Editing switches nothing, unless a preview or
 * "Ausprobieren" runs. Switching scenes or leaving saves waiting edits and puts devices back. At
 * most SCENE_MAX_DEVICES devices (useSceneLimit), said before the click.
 */
export function useSceneEditor({ entry }: { entry: Ref<Entry> }) {
  const { t } = useI18n();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const versions = useVersionsStore();
  const entriesStore = useEntriesStore();
  const refusal = useSaveRefusal({ isNoted: () => scene.hasRemoteChange.value });
  const scene = useSceneDraft({ sceneId: () => entry.value.entityId });
  const limit = useSceneLimit(scene.order);

  function fail(error: unknown): void {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }

  /** HA did not save the scene (null: gone meanwhile), or it changed there since it loaded (409). */
  async function refused(options: { entityId: string | null; error: unknown }): Promise<void> {
    const { entityId, error } = options;
    if (entityId) await refusal.tell({ entityId, error, showHa: scene.showChangeInHa });
  }

  // reactive(): the template reads isPreviewing and isAutoSave without .value.
  const preview = reactive(
    useScenePreview({
      sceneId: () => entry.value.entityId,
      entities: scene.entities,
      nameOf: (id) => scene.deviceOf(id).name,
      fail,
    }),
  );
  const autoSave = reactive(
    useSceneAutoSave({
      loadedId: scene.loadedId,
      saved: scene.saved,
      isDirty: scene.isDirty,
      hasRemoteChange: scene.hasRemoteChange,
      saving: scene.saving,
      isEditable: () => scene.view.value?.isEditable === true,
      isTooBig: () => limit.isTooBig.value,
      entities: scene.entities,
      send: scene.send,
      showAnswer: scene.showAnswer,
      nameOfScene: () => entry.value.name,
      onUndone: (name) => {
        preview.showAgain();
        toasts.show({ text: t("scene.toast.undoneAll", { name }) });
      },
      refused,
    }),
  );

  // Dragging an entity from the list onto the device list
  const entityDrop = useSceneEntityDrop({
    isEditable: computed(() => scene.view.value?.isEditable === true),
    deviceIds: scene.order,
    addBlocked: limit.addBlocked,
    add,
  });

  const isFooterShown = computed(() => {
    const isReady =
      scene.view.value?.isEditable === true && !scene.hasError.value && !scene.isLoading.value;
    const hasStatus = autoSave.isAutoSave && autoSave.undo !== null;

    // A scene opened with too many devices: the save line says so at once
    return isReady && (scene.isDirty.value || hasStatus || limit.isTooBig.value);
  });

  scene.keepEditsInDrafts();

  // ---- editing (switches nothing, unless a preview or "Ausprobieren" runs) -------------------

  function change({ id, value }: { id: string; value: SceneValue }): void {
    scene.setValue({ id, value });
    preview.showLive(id);
  }

  /** Takes everything the device has right now, also what the editor has no control for. */
  function takeCurrent(id: string): void {
    const current = scene.deviceOf(id).current;
    if (!current) return;

    change({ id, value: { state: current.state, ...current.attributes } });
    toasts.show({ text: t("scene.toast.taken", { name: scene.deviceOf(id).name }) });
  }

  /** Out of the scene first: when HA answers, another scene may be shown, with the same device. */
  async function remove(id: string): Promise<void> {
    scene.removeDevice(id);
    await preview.restoreDevice(id);
  }

  async function add(id: string): Promise<void> {
    // The button and the drop place say why a full scene takes no further device
    if (scene.order.value.includes(id) || limit.addBlocked.value) return;

    try {
      const device = await fetchSceneDevice(id);
      scene.addDevice({ id, device });
      change({ id, value: device.values ?? { state: "on" } });
      toasts.show({ text: t("scene.toast.added", { name: device.name }) });
    } catch (error) {
      fail(error);
    }
  }

  // ---- saving -------------------------------------------------------------------------------

  async function save(): Promise<void> {
    const entityId = scene.loadedId.value;
    if (!entityId) return;
    // Another scene may be open once HA answers: the message is about this one
    const { name } = entry.value;
    const own = holdId(entityId);

    scene.saving.start(entityId);

    try {
      await scene.send(entityId);
      void versions.noteSaved(own.now() ?? entityId);
      toasts.show({ text: t("scene.toast.saved", { name }) });
      if (scene.loadedId.value === own.now()) autoSave.reset();
    } catch (error) {
      await refused({ entityId: own.now(), error });
    } finally {
      own.release();
      scene.saving.end(entityId);
    }
  }

  function discard(): void {
    scene.resetToSaved();
    preview.showAgain();
  }

  // ---- switching scenes and leaving: waiting edits are saved, devices go back ----------------

  /**
   * An edit still waiting is saved for the scene it was made in: renamed in HA, under its new entity
   * ID; gone there, not at all. Its old entity ID may be another scene's by now (0.18, Fund 132).
   */
  function followInHa(left: Entry): void {
    const { entries } = entriesStore;
    if (entries.length === 0 || scene.loadedId.value !== left.entityId) return;
    scene.loadedId.value = entries.find((item) => isSameThing(item, left))?.entityId ?? null;
  }

  watch(
    entry,
    (next, previous) => {
      if (next.entityId === previous?.entityId) return;
      if (previous) followInHa(previous);
      autoSave.flush();
      if (previous) preview.leave(previous.entityId);
      autoSave.reset();
      scene.loadedId.value = null;
      void scene.load();
    },
    { immediate: true },
  );

  onBeforeUnmount(() => {
    followInHa(entry.value);
    autoSave.flush();
    preview.leave(entry.value.entityId);
  });

  return {
    ...scene,
    preview,
    autoSave,
    entityDrop,
    limit: reactive(limit),
    isFooterShown,
    change,
    takeCurrent,
    remove,
    add,
    save,
    discard,
  };
}
