// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { isSceneTrialRunning, putSceneTrialBack } from "@/services/sceneTrial";
import {
  previewScene,
  restoreScene,
  restoreSceneOnLeave,
  type PreviewSceneOptions,
} from "@/services/scenesService";
import { useToastStore } from "@/stores/toastStore";

import { useScenePreview } from "../useScenePreview";

vi.mock("@/services/scenesService", () => ({
  previewScene: vi.fn<(options: PreviewSceneOptions) => Promise<void>>(),
  restoreScene: vi.fn<() => Promise<void>>(),
  restoreSceneOnLeave: vi.fn<() => void>(),
}));

const SCENE = "scene.abend";
const OTHER = "scene.morgen";
const LIGHT = "light.flur";
const KEY = "k".repeat(43);

let close: (() => void) | null = null;

/** An answer of HA that arrives, or fails, only when the test says so. */
function later() {
  let arrive!: () => void;
  let refuse!: (reason: Error) => void;
  const answer = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    refuse = reject;
  });
  return { answer, arrive, refuse };
}

/** The trial of the given preview (the first without a number), as it was sent. */
const trialOf = (index = 0): string => vi.mocked(previewScene).mock.calls[index]?.[0].trialId ?? "";

const toastTexts = (): string[] => useToastStore().toasts.map((toast) => toast.text);

/** The preview of "scene.abend" with one light. `goTo` opens another scene, as the editor does. */
function openPreview() {
  let preview!: ReturnType<typeof useScenePreview>;
  const fail = vi.fn<(error: unknown) => void>();
  let shownScene = SCENE;
  const editor = mount(
    defineComponent({
      setup() {
        preview = useScenePreview({
          sceneId: () => shownScene,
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
  const goTo = (next: string): void => {
    const left = shownScene;
    shownScene = next;
    preview.leave(left);
  };
  return { preview, fail, goTo };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(previewScene).mockReset().mockResolvedValue();
  vi.mocked(restoreScene).mockReset().mockResolvedValue();
  vi.mocked(restoreSceneOnLeave).mockReset();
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

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({
      entityId: SCENE,
      trialId: trialOf(),
      key: KEY,
    });
    expect(preview.trying.size).toBe(0);
    expect(isSceneTrialRunning()).toBe(false);
    expect(useToastStore().toasts.map((toast) => toast.text)).toContain(de.scene.toast.restored);
  });

  it("counts a preview still on its way: the backend puts back what it switches", async () => {
    vi.mocked(previewScene).mockReturnValue(later().answer);
    const { preview } = openPreview();
    void preview.togglePreview();
    expect(isSceneTrialRunning()).toBe(true);

    await putSceneTrialBack(KEY);

    expect(restoreScene).toHaveBeenCalledTimes(1);
    expect(preview.isPreviewing.value).toBe(false);
    expect(isSceneTrialRunning()).toBe(false);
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
    await flushPromises();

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

    expect(restoreScene).toHaveBeenCalledWith({ entityId: SCENE, trialId: trialOf() });
    expect(previewScene).toHaveBeenCalledTimes(1);
  });
});

describe("useScenePreview: another entry before HA has answered (Session 271, G3)", () => {
  it.each([
    { button: "Vorschau", press: "togglePreview" as const },
    { button: "Ausprobieren", press: "tryDevice" as const },
  ])("puts the left scene back at once, „$button“ lands later", async ({ press }) => {
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    const { preview, fail, goTo } = openPreview();
    void preview[press](LIGHT);
    await flushPromises();

    goTo(OTHER);
    await flushPromises();
    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, trialId: trialOf() });

    request.arrive();
    await flushPromises();
    // The new scene shows nothing of it
    expect([preview.isPreviewing.value, preview.trying.size]).toEqual([false, 0]);
    expect(toastTexts()).toEqual([de.scene.toast.restored]);
    expect(fail).not.toHaveBeenCalled();
    expect(isSceneTrialRunning()).toBe(false);
  });

  it("puts back also when HA answers with an error: some devices may have switched", async () => {
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    const { preview, fail, goTo } = openPreview();
    void preview.togglePreview();
    await flushPromises();

    goTo(OTHER);
    const error = new Error("HA");
    request.refuse(error);
    await flushPromises();

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, trialId: trialOf() });
    expect(fail).toHaveBeenCalledExactlyOnceWith(error);
  });

  it("back and forth: every stay is a trial of its own", async () => {
    const { preview, goTo } = openPreview();
    await preview.togglePreview();
    goTo(OTHER);
    goTo(SCENE);

    await preview.tryDevice("light.kueche");

    expect(trialOf(1)).not.toBe(trialOf(0));
    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, trialId: trialOf() });
    expect([...preview.trying]).toEqual(["light.kueche"]);
  });

  it("„Vorschau beenden“ ends the trial, the next one is new", async () => {
    const { preview } = openPreview();
    await preview.togglePreview();
    await preview.togglePreview();
    await preview.togglePreview();

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, trialId: trialOf() });
    expect(trialOf(1)).not.toBe(trialOf(0));
  });

  it("the page closes: one last request, and nothing is shown should it come back", async () => {
    const { preview } = openPreview();
    void preview.togglePreview();
    await flushPromises();

    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pagehide"));

    expect(restoreSceneOnLeave).toHaveBeenCalledExactlyOnceWith({
      entityId: SCENE,
      trialId: trialOf(),
    });
    expect(preview.isPreviewing.value).toBe(false);
  });

  it("a slow „Zurück“ of the left scene changes nothing in the new one", async () => {
    const back = later();
    const { preview, goTo } = openPreview();
    await preview.togglePreview();
    vi.mocked(restoreScene).mockReturnValueOnce(back.answer);
    void preview.togglePreview();
    await flushPromises();
    goTo(OTHER);
    await flushPromises();
    await preview.togglePreview();
    expect(preview.isPreviewing.value).toBe(true);

    back.arrive();
    await flushPromises();
    expect(preview.isPreviewing.value).toBe(true);
  });
});
