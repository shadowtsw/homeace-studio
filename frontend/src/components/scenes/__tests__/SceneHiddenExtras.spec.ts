// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchScene, saveScene, type SceneView } from "@/services/scenesService";
import { useSettingsStore } from "@/stores/settingsStore";
import type { Entry } from "@/types/entry";

import SceneEditorView from "../SceneEditorView.vue";

vi.mock("@/services/scenesService", () => ({
  fetchScene: vi.fn<(entityId: string) => Promise<SceneView>>(),
  saveScene: vi.fn<() => Promise<SceneView>>(),
  previewScene: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  restoreScene: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  restoreSceneOnLeave: vi.fn<() => void>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<(entityId: string) => Promise<void>>() }),
}));

const SECRET = "Geheim-5310";
/** As HA photographs a media player: with everything that opens it. */
const PLAYER = {
  state: "playing",
  volume_level: 0.3,
  access_token: SECRET,
  entity_picture_local: `/api/media_player_proxy/media_player.tv?token=${SECRET}&cache=1`,
  stream: { address: `rtsp://admin:${SECRET}@192.0.2.4` },
  source: "TV",
};
const SCENE: SceneView = {
  entityId: "scene.abend",
  isEditable: true,
  devices: [
    { entityId: "light.a", name: "A", domain: "light", values: { state: "on" }, current: null },
    {
      entityId: "media_player.tv",
      name: "TV",
      domain: "media_player",
      values: PLAYER,
      current: null,
    },
  ],
  temperatureUnit: "°C",
};

describe("a scene with a device that keeps what opens it", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("names it as verdeckt and saves it unchanged with another device's edit", async () => {
    vi.mocked(fetchScene).mockResolvedValue(structuredClone(SCENE));
    vi.mocked(saveScene).mockResolvedValue(structuredClone(SCENE));
    useSettingsStore().isSceneAutoSave = true;
    const wrapper = mount(SceneEditorView, {
      props: {
        entry: { entityId: "scene.abend", name: "Abend", labels: [] } as unknown as Entry,
        isTechnicalDetailsVisible: true,
      },
      attachTo: document.body,
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });
    await flushPromises();

    const player = wrapper.get('[data-scene-device="media_player.tv"]');
    expect(player.get(".scene-row__extras b").text()).toBe(
      "Lautstärke 30 % · access_token verdeckt · entity_picture_local verdeckt · " +
        "stream verdeckt · Quelle „TV“",
    );
    expect(document.body.innerHTML).not.toContain(SECRET);

    const lamp = wrapper.get('[data-scene-device="light.a"]');
    await lamp.findAll(".segmented__item")[1]?.trigger("click");
    await vi.waitFor(() => expect(vi.mocked(saveScene)).toHaveBeenCalled(), 3000);
    const [sent] = vi.mocked(saveScene).mock.calls[0] ?? [];
    expect(sent?.entities).toEqual({ "light.a": { state: "off" }, "media_player.tv": PLAYER });
    wrapper.unmount();
  });
});
