import { computed, reactive, ref, toRaw, watch } from "vue";

import { useSavingIds } from "@/composables/forms/useSavingIds";
import { fetchScene, saveScene, type SceneDevice, type SceneView } from "@/services/scenesService";
import { useDraftsStore, type SceneEntities } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import type { SentDraft } from "@/utils/drafts";
import { domainOf, type SceneValue } from "@/utils/sceneValues";

const same = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) === JSON.stringify(second);

export const valuesOf = (result: SceneView): SceneEntities =>
  Object.fromEntries(result.devices.map((d) => [d.entityId, d.values ?? {}]));

/**
 * What a scene sets, as HA has it saved (`saved`) and as the user edits it (`draft`); `order`
 * keeps the rows. Edits are kept in the drafts store, so they survive switching tabs and entries.
 */
export function useSceneDraft({ sceneId }: { sceneId: () => string }) {
  const drafts = useDraftsStore();
  const loadOrder = useLoadOrderStore();

  const view = ref<SceneView | null>(null);
  const devices = reactive(new Map<string, SceneDevice>());
  const saved = ref<SceneEntities>({});
  const draft = ref<SceneEntities>({});
  const order = ref<string[]>([]);
  const isLoading = ref(false);
  const hasError = ref(false);
  /** The scene the shown values belong to; null while another one loads. */
  const loadedId = ref<string | null>(null);
  const saving = useSavingIds(() => loadedId.value);

  const entities = (): SceneEntities =>
    Object.fromEntries(order.value.map((id) => [id, draft.value[id] ?? {}]));
  const isDirty = computed(() => !same(entities(), saved.value));
  /** HA has other values than when the edits started. */
  const hasRemoteChange = computed(() => {
    const kept = loadedId.value ? drafts.scenes[loadedId.value] : undefined;

    return kept !== undefined && !same(kept.base, saved.value);
  });
  /** Devices added in the editor that HA does not have in the scene yet. */
  const addedDevices = (): SceneDevice[] =>
    order.value.filter((id) => !(id in saved.value)).map(deviceOf);

  function deviceOf(id: string): SceneDevice {
    return (
      devices.get(id) ?? {
        entityId: id,
        name: id,
        domain: domainOf(id),
        values: null,
        current: null,
      }
    );
  }

  async function load(): Promise<void> {
    const entityId = sceneId();
    isLoading.value = true;
    hasError.value = false;

    try {
      // Waits for a save of this scene that still runs: HA has the old values until it ends
      const result = await loadOrder.load({ entityId, fetch: () => fetchScene(entityId) });
      if (entityId !== sceneId()) return;
      show(result);
    } catch {
      if (entityId === sceneId()) hasError.value = true;
    } finally {
      // The next scene is still loading then: ended here, it would show this one's values
      if (entityId === sceneId()) isLoading.value = false;
    }
  }

  /** Shows a scene as HA has it, or with the edits kept from before switching tabs or entries. */
  function show(result: SceneView): void {
    // Devices from HA plus the ones added in a kept draft
    const kept = drafts.scenes[result.entityId];
    const shownDevices = [...result.devices, ...(kept?.added ?? [])];
    view.value = result;
    devices.clear();
    for (const device of shownDevices) {
      devices.set(device.entityId, device);
    }

    // Values: the kept draft wins over what HA has
    saved.value = valuesOf(result);
    // toRaw: Vue wraps refs in proxies, which structuredClone cannot copy.
    draft.value = structuredClone(toRaw(kept?.value ?? saved.value));
    order.value = Object.keys(draft.value);
    loadedId.value = result.entityId;
  }

  /**
   * Saves what the open scene sets now and takes over what HA saved. Edits made while saving stay
   * as a draft (automatic saving sends them next); if another scene was opened meanwhile, only its
   * kept draft is done.
   *
   * @throws ApiError when HA refuses, or the scene changed there since `saved`.
   */
  async function send(entityId: string): Promise<void> {
    // `base`: what the editor shows as HA's; after the footer's note it is saved over on purpose
    const [values, base] = [entities(), saved.value];
    const sending = drafts.sendScene(entityId);

    try {
      const result = await loadOrder.save({
        entityId,
        send: () => saveScene({ entityId, entities: values, base }),
      });
      showAnswer({ entityId, sending, result });
    } catch (error) {
      sending.failed();
      throw error;
    }
  }

  /**
   * HA's answer to a save (or to "Alles rückgängig"): shown as the scene, or below the edits made
   * while it saved, which stay. Another scene opened meanwhile: only its kept draft is done.
   */
  function showAnswer({
    entityId,
    sending,
    result,
  }: {
    entityId: string;
    sending: SentDraft<SceneEntities>;
    result: SceneView;
  }): void {
    const isEditedOn = sending.saved(valuesOf(result));
    if (loadedId.value !== entityId) return;
    if (isEditedOn) showBelowEdits(result);
    else show(result);
  }

  /** HA's answer to a save while the user edited further: it is the saved one, the edits stay. */
  function showBelowEdits(result: SceneView): void {
    showSaved(result);
    drafts.keepScene({
      entityId: result.entityId,
      saved: saved.value,
      value: entities(),
      added: addedDevices(),
    });
  }

  /** HA's scene becomes the saved one; what the editor sets stays. */
  function showSaved(result: SceneView): void {
    view.value = result;
    for (const device of result.devices) devices.set(device.entityId, device);
    saved.value = valuesOf(result);
  }

  /**
   * Someone changed the scene in HA since it loaded, and nothing was saved: HA's values become the
   * saved ones quietly (no loading state), the edits stay, and `hasRemoteChange` tells the footer
   * (0.17.0, Session 27).
   *
   * @returns Whether the footer says it: with no edits there is nothing to save over.
   * @throws when HA's scene does not load.
   */
  async function showChangeInHa(entityId: string): Promise<boolean> {
    const result = await loadOrder.load({ entityId, fetch: () => fetchScene(entityId) });
    if (loadedId.value === entityId) showSaved(result);
    return hasRemoteChange.value;
  }

  /**
   * Every edit goes into the drafts store. Called by the editor after its automatic saving is set
   * up, so both watchers run in the same order as always.
   */
  function keepEditsInDrafts(): void {
    watch(
      [draft, order],
      () => {
        if (!loadedId.value || !view.value?.isEditable) return;

        drafts.keepScene({
          entityId: loadedId.value,
          saved: saved.value,
          value: entities(),
          added: addedDevices(),
        });
      },
      { deep: true },
    );
  }

  function setValue({ id, value }: { id: string; value: SceneValue }): void {
    draft.value = { ...draft.value, [id]: value };
  }

  function removeDevice(id: string): void {
    const next = { ...draft.value };
    delete next[id];
    draft.value = next;
    order.value = order.value.filter((item) => item !== id);
  }

  function addDevice({ id, device }: { id: string; device: SceneDevice }): void {
    devices.set(id, device);
    order.value = [...order.value, id];
  }

  /** Back to what HA has saved. */
  function resetToSaved(): void {
    // toRaw: Vue wraps refs in proxies, which structuredClone cannot copy.
    draft.value = structuredClone(toRaw(saved.value));
    order.value = Object.keys(saved.value);
  }

  return {
    view,
    saved,
    draft,
    order,
    isLoading,
    hasError,
    saving,
    isSaving: saving.isSaving,
    loadedId,
    entities,
    isDirty,
    hasRemoteChange,
    deviceOf,
    load,
    show,
    showAnswer,
    send,
    showChangeInHa,
    keepEditsInDrafts,
    setValue,
    removeDevice,
    addDevice,
    resetToSaved,
  };
}
