// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { SCENE_MAX_DEVICES } from "@/core/scenes/limits";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { fetchScene, fetchSceneDevice, saveScene, type SceneView } from "@/services/scenesService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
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

/** The scene editor of "scene.abend", opened with the light "on" (or another view). */
async function openScene(view: SceneView = sceneWith("on")) {
  vi.mocked(fetchScene).mockResolvedValueOnce(view);
  let editor!: ReturnType<typeof useSceneEditor>;
  const Host = defineComponent({
    setup() {
      editor = useSceneEditor({
        entry: ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry),
      });
      return () => null;
    },
  });
  mount(Host, {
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

/** A scene of this many lights, all "on". */
const sceneOf = (count: number): SceneView => ({
  ...sceneWith("on"),
  devices: Array.from({ length: count }, (_, index) => ({
    entityId: `light.l${index}`,
    name: `L${index}`,
    domain: "light",
    values: { state: "on" },
    current: null,
  })),
});
const newLight = {
  entityId: "light.neu",
  name: "Neu",
  shortName: "Neu",
  domain: "light",
  state: "off",
  unit: null,
  deviceClass: null,
} as EntityOption;
const FULL = "Höchstens 200 Geräte in einer Szene.";

describe("useSceneEditor: at most 200 devices, said before the click (Session 84)", () => {
  afterEach(() => usePlainEntityDrag().end());

  it("a full scene: adding says why and fetches nothing, a new device dropped says why", async () => {
    const editor = await openScene(sceneOf(SCENE_MAX_DEVICES));

    expect(editor.limit.addBlocked).toBe(FULL);
    expect(editor.limit.isTooBig).toBe(false);
    expect(editor.isFooterShown.value).toBe(false);

    await editor.add("light.neu");
    expect(vi.mocked(fetchSceneDevice)).not.toHaveBeenCalled();

    usePlainEntityDrag().start(newLight);
    expect(editor.entityDrop.sign.value).toEqual({ text: FULL, isOk: false });
    // One already in still lights up
    usePlainEntityDrag().start({ ...newLight, entityId: "light.l7" });
    expect(editor.entityDrop.sign.value).toEqual({ text: "Schon in der Szene", isOk: true });
  });

  it("one device less: adding and dropping work as before", async () => {
    const editor = await openScene(sceneOf(SCENE_MAX_DEVICES - 1));

    expect(editor.limit.addBlocked).toBeNull();
    usePlainEntityDrag().start(newLight);
    expect(editor.entityDrop.sign.value?.isOk).toBe(true);
  });

  it("opened with more: the save line shows at once, with the reason and the ways out", async () => {
    const editor = await openScene(sceneOf(214));

    expect(editor.isFooterShown.value).toBe(true);
    expect(editor.limit.tooBig).toBe(FULL);
    expect(editor.limit.note).toBe(
      "Diese Szene hat 214 Geräte, HomeAce Studio speichert höchstens 200. Entferne Geräte oder bearbeite die Szene in Home Assistant.",
    );
  });

  it("automatic saving waits while too big and saves once it is small enough", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const editor = await openScene(sceneOf(214));
    const loaded = editor.entities();
    expect(editor.autoSave.isAutoSave).toBe(false);

    editor.change({ id: "light.l0", value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);
    expect(vi.mocked(saveScene)).not.toHaveBeenCalled();

    vi.mocked(saveScene).mockResolvedValueOnce(sceneOf(SCENE_MAX_DEVICES));
    for (let index = SCENE_MAX_DEVICES; index < 214; index += 1) {
      await editor.remove(`light.l${index}`);
    }
    expect(editor.autoSave.isAutoSave).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);

    expect(vi.mocked(saveScene)).toHaveBeenCalledTimes(1);
    const [sent] = vi.mocked(saveScene).mock.calls[0];
    expect(Object.keys(sent.entities)).toHaveLength(SCENE_MAX_DEVICES);
    // HA's scene as loaded goes along whole, so the server can see nothing changed meanwhile
    expect(sent.base).toEqual(loaded);
  });
});
