// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { createI18n } from "vue-i18n";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import de from "@/locales/de";
import { fetchScene, saveScene, type ScenePreview, type SceneView } from "@/services/scenesService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";

import { useSceneEditor } from "../useSceneEditor";

type SaveOptions = Parameters<typeof saveScene>[0];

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

const OLD = "scene.abend";
const NEW = "scene.abend_neu";

/** Home Assistant with one scene, whatever its entity ID is right now. */
let inHa: string;
const view = (entityId: string): SceneView => ({
  entityId,
  isEditable: true,
  devices: [
    {
      entityId: "light.flur",
      name: "Flur",
      domain: "light",
      values: { state: inHa },
      current: null,
    },
  ],
  temperatureUnit: "°C",
});
const entryOf = (entityId: string, registryId = "r1") =>
  ({ entityId, registryId, name: "Abend", labels: [] }) as unknown as Entry;

async function openScene() {
  const entry = ref(entryOf(OLD));
  const isOpen = ref(true);
  useEntriesStore().entries = [entry.value];
  let editor!: ReturnType<typeof useSceneEditor>;
  const Scene = defineComponent({
    setup() {
      editor = useSceneEditor({ entry });
      return () => null;
    },
  });
  mount(defineComponent({ setup: () => () => (isOpen.value ? h(Scene) : null) }), {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await vi.advanceTimersByTimeAsync(10);
  /** What a fresh list does (`useGoneEntries`). */
  function renameInHa(): void {
    useEntryDrafts().move([{ from: OLD, to: NEW }]);
    useStudioStore().selectEntry(NEW);
    useEntriesStore().entries = [entryOf(NEW)];
    entry.value = entryOf(NEW);
  }
  const turn = (state: string) => editor.change({ id: "light.flur", value: { state } });
  return { editor, entry, isOpen, renameInHa, turn };
}

const sentTo = () =>
  vi
    .mocked(saveScene)
    .mock.calls.map(([{ entityId, entities }]) => [entityId, entities["light.flur"]?.state]);

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  useSettingsStore().isSceneAutoSave = true;
  useStudioStore().selectEntry(OLD);
  inHa = "on";
  vi.mocked(fetchScene)
    .mockReset()
    .mockImplementation(async (entityId) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return view(entityId);
    });
  vi.mocked(saveScene)
    .mockReset()
    .mockImplementation(async ({ entityId, entities }: SaveOptions) => {
      inHa = String(entities["light.flur"]?.state);
      return view(entityId);
    });
});
afterEach(() => vi.useRealTimers());

describe("useSceneEditor: the scene is renamed in HA (0.18, 284 finding 5)", () => {
  it("an edit still waiting for its automatic save goes to the new entity ID", async () => {
    const { editor, renameInHa, turn } = await openScene();
    turn("off");
    await flushPromises();
    renameInHa();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(1000);

    expect(sentTo()).toEqual([[NEW, "off"]]);
    expect(editor.loadedId.value).toBe(NEW);
    expect(editor.entities()).toEqual({ "light.flur": { state: "off" } });
    expect(useDraftsStore().unsavedIds.size).toBe(0);
  });

  it.each(["closed", "another scene opens"])(
    "deleted in HA, another scene has its entity ID now: the waiting edit goes nowhere (%s)",
    async (then) => {
      const { entry, isOpen, turn } = await openScene();
      turn("off");
      await flushPromises();
      useEntryDrafts().drop(OLD);
      useEntriesStore().entries = [entryOf(OLD, "r2"), entryOf("scene.morgen", "r3")];
      if (then === "closed") isOpen.value = false;
      else entry.value = entryOf("scene.morgen", "r3");
      await vi.advanceTimersByTimeAsync(5000);

      expect(sentTo()).toEqual([]);
    },
  );

  it("renamed while it saves by itself: what was edited meanwhile is saved, too", async () => {
    const { editor, renameInHa, turn } = await openScene();
    let answer: () => void = () => undefined;
    vi.mocked(saveScene).mockImplementationOnce(
      ({ entityId }: SaveOptions) =>
        new Promise((resolve) => {
          answer = () => {
            inHa = "off";
            resolve(view(entityId));
          };
        }),
    );
    turn("off");
    await vi.advanceTimersByTimeAsync(1000);
    turn("dim");
    await flushPromises();
    renameInHa();
    await flushPromises();
    answer();
    await vi.advanceTimersByTimeAsync(5000);

    expect(sentTo()).toEqual([
      [OLD, "off"],
      [NEW, "dim"],
    ]);
    expect(editor.entities()).toEqual({ "light.flur": { state: "dim" } });
    expect(useDraftsStore().unsavedIds.size).toBe(0);
  });

  it("saved by hand and renamed meanwhile: shown as saved under the new entity ID", async () => {
    useSettingsStore().isSceneAutoSave = false;
    const { editor, renameInHa, turn } = await openScene();
    let answer: () => void = () => undefined;
    vi.mocked(saveScene).mockImplementationOnce(
      ({ entityId }: SaveOptions) =>
        new Promise((resolve) => {
          answer = () => {
            inHa = "off";
            resolve(view(entityId));
          };
        }),
    );
    turn("off");
    await flushPromises();
    const saving = editor.save();
    renameInHa();
    await flushPromises();
    answer();
    await saving;
    await vi.advanceTimersByTimeAsync(10);

    expect(editor.loadedId.value).toBe(NEW);
    expect(editor.isDirty.value).toBe(false);
    expect(editor.entities()).toEqual({ "light.flur": { state: "off" } });
    expect(useDraftsStore().unsavedIds.size).toBe(0);
  });
});
