// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref, type Ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { HIDDEN_STATE_FIELD } from "@/core/helpers/hiddenText";
import { SCENE_MAX_DEVICES } from "@/core/scenes/limits";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import {
  fetchScene,
  fetchSceneDevice,
  restoreScene,
  saveScene,
  type ScenePreview,
  type SceneView,
} from "@/services/scenesService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useSceneEditor } from "../useSceneEditor";

vi.mock("@/services/scenesService", () => ({
  fetchScene: vi.fn<(entityId: string) => Promise<SceneView>>(),
  saveScene: vi.fn<(options: { entityId: string }) => Promise<SceneView>>(),
  fetchSceneDevice: vi.fn<() => Promise<never>>(),
  previewScene: vi.fn<() => Promise<ScenePreview>>(() => Promise.resolve({ leftOut: [] })),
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

const PIN = "input_text.pin";
/** A scene with a password helper: what it keeps and what the helper holds now, both sealed. */
const sceneWithPin = (kept: string): SceneView => ({
  ...sceneWith("on"),
  devices: [
    {
      entityId: PIN,
      name: "PIN",
      domain: "input_text",
      values: { mode: "password", [HIDDEN_STATE_FIELD]: kept },
      current: { attributes: { mode: "password" }, hiddenState: "now" },
    },
  ],
});

/** The scene editor of "scene.abend", opened with the light "on" (or another view). */
async function openScene({
  view = sceneWith("on"),
  isOpen = ref(true),
  entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry),
}: { view?: SceneView; isOpen?: Ref<boolean>; entry?: Ref<Entry> } = {}) {
  vi.mocked(fetchScene).mockResolvedValueOnce(view);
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
  useStudioStore().selectEntry(ID);
  vi.mocked(fetchScene).mockReset();
  vi.mocked(saveScene).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useSceneEditor: a password helper", () => {
  it("sends back what it got, and takes over the value of now without knowing it", async () => {
    const editor = await openScene({ view: sceneWithPin("kept") });
    const kept = { [PIN]: { mode: "password", [HIDDEN_STATE_FIELD]: "kept" } };
    expect(editor.entities()).toEqual(kept);
    expect(editor.isDirty.value).toBe(false);

    editor.takeCurrent(PIN);
    await flushPromises();
    expect(editor.isDirty.value).toBe(true);
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWithPin("now"));
    await editor.save();

    expect(vi.mocked(saveScene)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entities: { [PIN]: { mode: "password", [HIDDEN_STATE_FIELD]: "now" } },
        base: kept,
      }),
    );
    expect(editor.isDirty.value).toBe(false);
  });
});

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

  it("automatic saving: back at the scene later, it waits for a click like when one stays (Fund 128)", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    // The edit HomeAce did not save before, as the drafts keep it
    useDraftsStore().keepScene({
      entityId: ID,
      saved: valuesWith("on"),
      value: valuesWith("off"),
      added: [],
    });

    // Somebody set another value in HA since the edit began
    const editor = await openScene({ view: sceneWith("dim") });
    expect([editor.hasRemoteChange.value, editor.autoSave.isAutoSave]).toEqual([true, false]);
    expect(editor.isFooterShown.value).toBe(true);
    // Neither the time nor another edit saves over it, and leaving does not either
    await vi.advanceTimersByTimeAsync(5000);
    editor.change({ id: "light.flur", value: { state: "off", brightness: 40 } });
    await vi.advanceTimersByTimeAsync(5000);
    editor.autoSave.flush();
    await flushPromises();
    expect(vi.mocked(saveScene)).not.toHaveBeenCalled();

    // The click does, and from then on it saves by itself again
    vi.mocked(saveScene).mockResolvedValueOnce(sceneWith("off"));
    await editor.save();
    expect(vi.mocked(saveScene)).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ base: valuesWith("dim") }),
    );
    expect(editor.autoSave.isAutoSave).toBe(true);
  });

  it("automatic saving: HA's change shows up while an edit waits for its second, nothing is sent", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const editor = await openScene();
    editor.change({ id: "light.flur", value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(500);

    editor.show(sceneWith("dim"));
    editor.autoSave.flush();
    await vi.advanceTimersByTimeAsync(5000);

    expect(vi.mocked(saveScene)).not.toHaveBeenCalled();
    expect(editor.entities()).toEqual(valuesWith("off"));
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
    const editor = await openScene({ view: sceneOf(SCENE_MAX_DEVICES) });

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
    const editor = await openScene({ view: sceneOf(SCENE_MAX_DEVICES - 1) });

    expect(editor.limit.addBlocked).toBeNull();
    usePlainEntityDrag().start(newLight);
    expect(editor.entityDrop.sign.value?.isOk).toBe(true);
  });

  it("opened with more: the save line shows at once, with the reason and the ways out", async () => {
    const editor = await openScene({ view: sceneOf(214) });

    expect(editor.isFooterShown.value).toBe(true);
    expect(editor.limit.tooBig).toBe(FULL);
    expect(editor.limit.note).toBe(
      "Diese Szene hat 214 Geräte, HomeAce Studio speichert höchstens 200. Entferne Geräte oder bearbeite die Szene in Home Assistant.",
    );
  });

  it("automatic saving waits while too big and saves once it is small enough", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const editor = await openScene({ view: sceneOf(214) });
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
    const [sent] = vi.mocked(saveScene).mock.calls[0] ?? [];
    expect(Object.keys(sent?.entities ?? {})).toHaveLength(SCENE_MAX_DEVICES);
    // HA's scene as loaded goes along whole, so the server can see nothing changed meanwhile
    expect(sent?.base).toEqual(loaded);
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
    const editor = await openScene({ isOpen });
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
    const editor = await openScene({ entry });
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

describe("useSceneEditor: saved while the next scene is open already", () => {
  it("the message names the scene that was saved, not the open one", async () => {
    const entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry);
    const editor = await openScene({ entry });
    let endSave!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    editor.change({ id: "light.flur", value: { state: "off" } });
    await flushPromises();
    const saving = editor.save();

    vi.mocked(fetchScene).mockResolvedValue({ ...sceneWith("on"), entityId: "scene.morgen" });
    entry.value = { entityId: "scene.morgen", name: "Morgen", labels: [] } as unknown as Entry;
    await flushPromises();
    endSave(sceneWith("off"));
    await saving;

    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "„Abend“ gespeichert, ohne dass etwas geschaltet hat",
    ]);
  });

  it('"Alles rückgängig" names the scene it went back in, too', async () => {
    const entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry);
    const editor = await openScene({ entry });
    useDraftsStore().noteAutoSave({ entityId: ID, before: valuesWith("off"), savedAt: "20:00" });
    let endUndo!: (view: SceneView) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((resolve) => (endUndo = resolve)));
    const undoing = editor.autoSave.undoAll();

    vi.mocked(fetchScene).mockResolvedValue({ ...sceneWith("on"), entityId: "scene.morgen" });
    entry.value = { entityId: "scene.morgen", name: "Morgen", labels: [] } as unknown as Entry;
    await flushPromises();
    endUndo(sceneWith("off"));
    await undoing;

    const [toast] = useToastStore().toasts;
    expect(toast?.text).toContain("Abend");
    expect(toast?.text).not.toContain("Morgen");
  });
});

describe("useSceneEditor: a save refused after the next scene was opened", () => {
  it("names the scene; the open one goes on saving by itself and says nothing of it", async () => {
    vi.useFakeTimers();
    useSettingsStore().isSceneAutoSave = true;
    const studio = useStudioStore();
    studio.selectEntry(ID);
    const entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry);
    const editor = await openScene({ entry });
    let refuse!: (error: unknown) => void;
    vi.mocked(saveScene).mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    editor.change({ id: "light.flur", value: { state: "off" } });
    await vi.advanceTimersByTimeAsync(1000);
    expect(editor.isSaving.value).toBe(true);

    vi.mocked(fetchScene).mockResolvedValue({ ...sceneWith("on"), entityId: "scene.morgen" });
    entry.value = { entityId: "scene.morgen", name: "Morgen", labels: [] } as unknown as Entry;
    studio.selectEntry("scene.morgen");
    await vi.advanceTimersByTimeAsync(10);
    expect(editor.isSaving.value).toBe(false);
    refuse(changedInHa());
    await vi.advanceTimersByTimeAsync(10);

    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "„scene.abend“ ist nicht gespeichert, deine Änderungen daran bleiben.",
    ]);
    expect(vi.mocked(saveScene)).toHaveBeenCalledTimes(1);
    expect(useDraftsStore().scenes[ID]?.value).toEqual(valuesWith("off"));
    expect(editor.autoSave.isAutoSave).toBe(true);
    expect(editor.hasRemoteChange.value).toBe(false);
  });
});

describe("useSceneEditor: a device taken out while it is shown", () => {
  it("a slow way back never takes the device out of the scene opened meanwhile", async () => {
    const entry = ref({ entityId: ID, name: "Abend", labels: [] } as unknown as Entry);
    const editor = await openScene({ entry });
    await editor.preview.tryDevice("light.flur");
    let arrive!: () => void;
    vi.mocked(restoreScene).mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));

    void editor.remove("light.flur");
    expect(editor.order.value).toEqual([]);

    // The other scene has the same light
    vi.mocked(fetchScene).mockResolvedValueOnce({ ...sceneWith("dim"), entityId: "scene.morgen" });
    entry.value = { ...entry.value, entityId: "scene.morgen", name: "Morgen" };
    await flushPromises();
    arrive();
    await flushPromises();

    expect(editor.order.value).toEqual(["light.flur"]);
    expect(editor.entities()).toEqual(valuesWith("dim"));
  });
});
