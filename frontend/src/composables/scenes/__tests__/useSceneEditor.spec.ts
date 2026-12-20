// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { fetchScene, saveScene, type SceneView } from "@/services/scenesService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { useSceneEditor } from "../useSceneEditor";

vi.mock("@/services/scenesService", () => ({
  fetchScene: vi.fn<(entityId: string) => Promise<SceneView>>(),
  saveScene: vi.fn<(options: { entityId: string }) => Promise<SceneView>>(),
  fetchSceneDevice: vi.fn<() => Promise<never>>(),
  previewScene: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  restoreScene: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  restoreSceneOnLeave: vi.fn<() => void>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<(entityId: string) => Promise<void>>() }),
}));

const ID = "scene.abend";
const sceneWith = (state: string): SceneView => ({
  entityId: ID,
  isEditable: true,
  devices: [
    { entityId: "light.flur", name: "Flur", domain: "light", values: { state }, current: null },
  ],
  temperatureUnit: "°C",
});
const valuesWith = (state: string) => ({ "light.flur": { state } });
const changedInHa = () => new ApiError("FLOW_CHANGED_IN_HA", 409, { params: { entityId: ID } });

/** The scene editor of "scene.abend", opened with the light "on". */
async function openScene(
  isOpen = ref(true),
  entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry),
) {
  vi.mocked(fetchScene).mockResolvedValueOnce(sceneWith("on"));
  let editor!: ReturnType<typeof useSceneEditor>;
  const Scene = defineComponent({
    setup() {
      editor = useSceneEditor({
        entry,
      });
      return () => null;
    },
  });
  // Another tab of the entry closes the editor
  mount(defineComponent({ setup: () => () => (isOpen.value ? h(Scene) : null) }), {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();

  return editor;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchScene).mockReset();
  vi.mocked(saveScene).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useSceneEditor: changed in HA meanwhile (0.17.0, Session 27)", () => {
  it("saving by hand: nothing saved, HA's values with the footer note, the edits stay", async () => {
    const editor = await openScene();
    editor.change({ id: "light.flur", value: { state: "off" } });
    await flushPromises();

    // Someone set the light to 50 % brightness in HA's scene editor meanwhile
    vi.mocked(saveScene).mockRejectedValueOnce(changedInHa());
    vi.mocked(fetchScene).mockResolvedValueOnce(sceneWith("dim"));
    await editor.save();

    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({ entities: valuesWith("off"), base: valuesWith("on") }),
    );
    expect(editor.hasRemoteChange.value).toBe(true);
    expect(editor.saved.value).toEqual(valuesWith("dim"));
    expect(editor.entities()).toEqual(valuesWith("off"));
    expect(useToastStore().toasts).toEqual([]);

    // Saving again overwrites what the note named, on purpose
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("off"));
    await editor.save();
    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({ entities: valuesWith("off"), base: valuesWith("dim") }),
    );
    expect(editor.hasRemoteChange.value).toBe(false);
  });

  it("automatic saving: falls back to the normal footer with the note, no toast", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const editor = await openScene();
    vi.mocked(saveScene).mockRejectedValueOnce(changedInHa());
    vi.mocked(fetchScene).mockResolvedValueOnce(sceneWith("dim"));

    editor.change({ id: "light.flur", value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);

    expect(vi.mocked(saveScene)).toHaveBeenCalledWith(
      expect.objectContaining({ entities: valuesWith("off"), base: valuesWith("on") }),
    );
    expect(editor.autoSave.isAutoSave).toBe(false);
    expect(editor.hasRemoteChange.value).toBe(true);
    expect(editor.entities()).toEqual(valuesWith("off"));
    expect(useToastStore().toasts).toEqual([]);
  });

  it('"Alles rückgängig" with nothing left to note in the footer: the refusal\'s text says it', async () => {
    const editor = await openScene();
    useDraftsStore().noteAutoSave({ entityId: ID, before: valuesWith("off"), savedAt: "20:00" });
    vi.mocked(saveScene).mockRejectedValueOnce(changedInHa());
    vi.mocked(fetchScene).mockResolvedValueOnce(sceneWith("dim"));

    await editor.autoSave.undoAll();

    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({ entities: valuesWith("off"), base: valuesWith("on") }),
    );
    expect(editor.saved.value).toEqual(valuesWith("dim"));
    expect(useToastStore().toasts).toHaveLength(1);
  });
});

describe("useSceneEditor: edited on while saving (0.17.1, review finding 2)", () => {
  const LAMP = "light.flur";

  it("changed back to the old value while saving: the light stays as it is now", async () => {
    const editor = await openScene();
    let endSave!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    editor.change({ id: LAMP, value: { state: "off" } });
    await flushPromises();
    const saving = editor.save();
    editor.change({ id: LAMP, value: { state: "on" } });
    await flushPromises();
    endSave(sceneWith("off"));
    await saving;

    expect(editor.saved.value).toEqual(valuesWith("off"));
    expect(editor.entities()).toEqual(valuesWith("on"));
    expect(useDraftsStore().scenes[ID]).toMatchObject({
      base: valuesWith("off"),
      value: valuesWith("on"),
    });
    expect(editor.hasRemoteChange.value).toBe(false);
  });

  it("automatic saving sends what was changed back while saving, too", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const editor = await openScene();
    let endSave!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("on"));
    editor.change({ id: LAMP, value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);
    editor.change({ id: LAMP, value: { state: "on" } });
    await vi.advanceTimersByTimeAsync(10);
    endSave(sceneWith("off"));
    await vi.advanceTimersByTimeAsync(1000);

    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({ entities: valuesWith("on"), base: valuesWith("off") }),
    );
    expect(editor.entities()).toEqual(valuesWith("on"));
    expect(editor.isDirty.value).toBe(false);
  });

  it("another tab while it saves by itself: the edit made meanwhile follows at once", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const isOpen = ref(true);
    const editor = await openScene(isOpen);
    let endSave!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("dim"));
    editor.change({ id: LAMP, value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);
    editor.change({ id: LAMP, value: { state: "dim" } });
    await vi.advanceTimersByTimeAsync(10);
    isOpen.value = false;
    await vi.advanceTimersByTimeAsync(10);
    // Back on the scene: it waits for both saves
    vi.mocked(fetchScene).mockClear();
    vi.mocked(fetchScene).mockResolvedValue(sceneWith("dim"));
    const loading = useLoadOrderStore().load({ entityId: ID, fetch: () => fetchScene(ID) });
    endSave(sceneWith("off"));
    await vi.advanceTimersByTimeAsync(10);

    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({ entities: valuesWith("dim"), base: valuesWith("off") }),
    );
    await expect(loading).resolves.toEqual(sceneWith("dim"));
    expect(useDraftsStore().scenes[ID]).toBeUndefined();
    await vi.advanceTimersByTimeAsync(5000);
    expect(vi.mocked(saveScene)).toHaveBeenCalledTimes(2);
  });

  it("edited on, then another scene opened: no false note about a change in HA", async () => {
    const editor = await openScene();
    let endSave!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    editor.change({ id: LAMP, value: { state: "off" } });
    await flushPromises();
    const saving = editor.save();
    editor.change({ id: LAMP, value: { state: "dim" } });
    await flushPromises();
    editor.loadedId.value = null;
    endSave(sceneWith("off"));
    await saving;

    expect(useDraftsStore().scenes[ID]).toMatchObject({
      base: valuesWith("off"),
      value: valuesWith("dim"),
    });
  });
});

describe("useSceneEditor: edited on while going back (0.17.3, Fund 63)", () => {
  it('"Alles rückgängig" keeps what was changed while it saves, and saves it next', async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const editor = await openScene();
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("off"));
    editor.change({ id: "light.flur", value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);

    let endUndo!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endUndo = resolve)));
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("dim"));
    const undoing = editor.autoSave.undoAll();
    editor.change({ id: "light.flur", value: { state: "dim" } });
    await vi.advanceTimersByTimeAsync(10);
    endUndo(sceneWith("on"));
    await undoing;

    expect(editor.saved.value).toEqual(valuesWith("on"));
    expect(editor.entities()).toEqual(valuesWith("dim"));
    expect(editor.isDirty.value).toBe(true);

    await vi.advanceTimersByTimeAsync(1500);
    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({ entities: valuesWith("dim"), base: valuesWith("on") }),
    );
    expect(editor.isDirty.value).toBe(false);
  });
});

describe("useSceneEditor: on to the next scene while it saves (0.17.3, Fund 67)", () => {
  it("the edit made while saving is saved too, and no dot stays in the list", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry);
    const editor = await openScene(ref(true), entry);
    let endSave!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("dim"));
    editor.change({ id: "light.flur", value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);
    editor.change({ id: "light.flur", value: { state: "dim" } });
    await vi.advanceTimersByTimeAsync(10);

    // On to the next scene at once
    vi.mocked(fetchScene).mockResolvedValue({ ...sceneWith("on"), entityId: "scene.morgen" });
    entry.value = { entityId: "scene.morgen", name: "Morgen", labels: [] } as unknown as Entry;
    await vi.advanceTimersByTimeAsync(10);
    endSave(sceneWith("off"));
    await vi.advanceTimersByTimeAsync(10);

    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entityId: ID,
        entities: valuesWith("dim"),
        base: valuesWith("off"),
      }),
    );
    expect(useDraftsStore().scenes[ID]).toBeUndefined();
    expect(editor.loadedId.value).toBe("scene.morgen");
  });
});
