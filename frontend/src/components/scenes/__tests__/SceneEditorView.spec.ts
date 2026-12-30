// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { SCENE_MAX_DEVICES } from "@/core/scenes/limits";
import de from "@/locales/de";
import {
  fetchScene,
  previewScene,
  saveScene,
  type ScenePreview,
  type SceneView,
} from "@/services/scenesService";
import type { Entry } from "@/types/entry";

import SceneEditorView from "../SceneEditorView.vue";

vi.mock("@/services/scenesService", () => ({
  fetchScene: vi.fn<(entityId: string) => Promise<SceneView>>(),
  saveScene: vi.fn<() => Promise<SceneView>>(),
  fetchSceneDevice: vi.fn<() => Promise<never>>(),
  previewScene: vi.fn<() => Promise<ScenePreview>>(() => Promise.resolve({ leftOut: [] })),
  restoreScene: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  restoreSceneOnLeave: vi.fn<() => void>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<(entityId: string) => Promise<void>>() }),
}));

const ID = "scene.abend";
const FULL = "Höchstens 200 Geräte in einer Szene.";

/** A scene of this many lights, all "on". */
const sceneOf = (count: number): SceneView => ({
  entityId: ID,
  isEditable: true,
  devices: Array.from({ length: count }, (_, index) => ({
    entityId: `light.l${index}`,
    name: `L${index}`,
    domain: "light",
    values: { state: "on" },
    current: null,
  })),
  temperatureUnit: "°C",
});

let wrapper: VueWrapper | undefined;

/** The editor of a scene with this many devices, its save line in the details' footer. */
async function open(count: number): Promise<VueWrapper> {
  vi.mocked(fetchScene).mockResolvedValueOnce(sceneOf(count));
  const footer = document.createElement("div");
  footer.id = "entry-detail-footer";
  document.body.append(footer);

  wrapper = mount(SceneEditorView, {
    props: {
      entry: { entityId: ID, name: "Abend", labels: [] } as unknown as Entry,
      isTechnicalDetailsVisible: false,
    },
    attachTo: document.body,
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { SceneDeviceRow: true },
    },
  });
  await flushPromises();

  return wrapper;
}

/** A button of the editor by its words. */
function button(view: VueWrapper, words: string) {
  return view.findAll("button").find((found) => found.text().includes(words));
}
const footer = () => document.querySelector<HTMLElement>("#entry-detail-footer");

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(saveScene).mockReset();
  vi.mocked(previewScene).mockClear();
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = "";
});

describe("SceneEditorView: at most 200 devices, said before the click (Session 84)", () => {
  it("opened with more: the save line says why at once, and a click saves nothing", async () => {
    await open(214);

    const line = footer()?.textContent ?? "";
    expect(line).toContain("Zu viele Geräte zum Speichern");
    expect(line).toContain("Diese Szene hat 214 Geräte, HomeAce Studio speichert höchstens 200.");
    expect(line).toContain("bearbeite die Szene in Home Assistant");

    const save = footer()?.querySelector<HTMLButtonElement>(".btn--primary");
    expect(save?.classList).toContain("btn--dimmed");
    expect(save?.title).toBe(FULL);
    save?.click();
    await flushPromises();

    expect(vi.mocked(saveScene)).not.toHaveBeenCalled();
    expect(footer()?.querySelector('[role="alert"]')?.textContent).toContain(FULL);
  });

  it("opened with more: the preview is dimmed and a click switches nothing", async () => {
    const view = await open(214);
    const preview = button(view, "Vorschau");

    expect(preview?.classes()).toContain("btn--dimmed");
    await preview?.trigger("click");
    await flushPromises();

    expect(vi.mocked(previewScene)).not.toHaveBeenCalled();
    expect(view.find('[data-blocked-reason][role="alert"]').text()).toContain(FULL);
  });

  it("a full scene: „+ Gerät hinzufügen“ is dimmed, a click says why and opens nothing", async () => {
    const view = await open(SCENE_MAX_DEVICES);
    const add = button(view, "Gerät hinzufügen");

    expect(add?.classes()).toContain("btn--dimmed");
    expect(add?.attributes("title")).toBe(FULL);
    await add?.trigger("click");

    expect(view.find(".scene-device-picker__panel").exists()).toBe(false);
    expect(view.find(".scene-device-picker__why").text()).toContain(FULL);
    // Nothing to save yet, and the preview works
    expect(footer()?.textContent ?? "").toBe("");
    expect(button(view, "Vorschau")?.classes()).not.toContain("btn--dimmed");
  });

  it("one device less: nothing is dimmed", async () => {
    const view = await open(SCENE_MAX_DEVICES - 1);

    expect(button(view, "Gerät hinzufügen")?.classes()).not.toContain("btn--dimmed");
    expect(button(view, "Vorschau")?.classes()).not.toContain("btn--dimmed");
  });
});
