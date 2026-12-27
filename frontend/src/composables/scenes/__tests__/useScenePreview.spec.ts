// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { isSceneTrialRunning, putSceneTrialBack } from "@/services/sceneTrial";
import { previewScene, restoreScene } from "@/services/scenesService";
import { useToastStore } from "@/stores/toastStore";

import { useScenePreview } from "../useScenePreview";

vi.mock("@/services/scenesService", () => ({
  previewScene: vi.fn<() => Promise<void>>(),
  restoreScene: vi.fn<() => Promise<void>>(),
  restoreSceneOnLeave: vi.fn<() => void>(),
}));

const SCENE = "scene.abend";
const LIGHT = "light.flur";
const KEY = "k".repeat(43);

let close: (() => void) | null = null;

/** The preview of "scene.abend" with one light. */
function openPreview() {
  let preview!: ReturnType<typeof useScenePreview>;
  const fail = vi.fn<(error: unknown) => void>();
  const editor = mount(
    defineComponent({
      setup() {
        preview = useScenePreview({
          sceneId: () => SCENE,
          entities: () => ({ [LIGHT]: { state: "on" } }),
          nameOf: () => "Flur",
          fail,
        });
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  close = () => editor.unmount();
  return { preview, fail };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(previewScene).mockReset().mockResolvedValue();
  vi.mocked(restoreScene).mockReset().mockResolvedValue();
});
afterEach(() => {
  close?.();
  close = null;
  vi.useRealTimers();
});

describe("useScenePreview: the login ends while devices are shown (Session 270)", () => {
  it("puts back what one tried device switched, with the given login, and says so", async () => {
    const { preview } = openPreview();
    await preview.tryDevice(LIGHT);
    expect(isSceneTrialRunning()).toBe(true);

    await putSceneTrialBack(KEY);

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, key: KEY });
    expect(preview.trying.size).toBe(0);
    expect(isSceneTrialRunning()).toBe(false);
    expect(useToastStore().toasts.map((toast) => toast.text)).toContain(de.scene.toast.restored);
  });

  it("waits for a preview still on its way, else it would land after the way back", async () => {
    let arrive: () => void = () => undefined;
    vi.mocked(previewScene).mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    const { preview } = openPreview();
    void preview.togglePreview();
    expect(isSceneTrialRunning()).toBe(true);

    const back = putSceneTrialBack(KEY);
    await flushPromises();
    expect(restoreScene).not.toHaveBeenCalled();

    arrive();
    await back;
    expect(restoreScene).toHaveBeenCalledTimes(1);
    expect(preview.isPreviewing.value).toBe(false);
  });

  it("drops a live edit that still waits", async () => {
    vi.useFakeTimers();
    const { preview } = openPreview();
    await preview.togglePreview();
    preview.showLive(LIGHT);

    await putSceneTrialBack(KEY);
    await vi.runAllTimersAsync();

    expect(previewScene).toHaveBeenCalledTimes(1);
  });

  it("stays shown when putting back failed, and names the error", async () => {
    const error = new Error("HA");
    vi.mocked(restoreScene).mockRejectedValue(error);
    const { preview, fail } = openPreview();
    await preview.togglePreview();

    await putSceneTrialBack(KEY);

    expect(fail).toHaveBeenCalledWith(error);
    expect(preview.isPreviewing.value).toBe(true);
    expect(isSceneTrialRunning()).toBe(true);
  });

  it("has nothing to put back once the editor is closed", async () => {
    const { preview } = openPreview();
    await preview.togglePreview();

    close?.();

    expect(isSceneTrialRunning()).toBe(false);
  });
});

describe("useScenePreview.leave", () => {
  it("drops a live edit that still waits: it would switch the device again", async () => {
    vi.useFakeTimers();
    const { preview } = openPreview();
    await preview.togglePreview();
    preview.showLive(LIGHT);

    preview.leave(SCENE);
    await vi.runAllTimersAsync();

    expect(restoreScene).toHaveBeenCalledWith({ entityId: SCENE });
    expect(previewScene).toHaveBeenCalledTimes(1);
  });
});
