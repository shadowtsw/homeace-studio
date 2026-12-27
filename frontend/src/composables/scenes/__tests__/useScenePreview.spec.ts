// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { isSceneTrialRunning, putSceneTrialBack } from "@/services/sceneTrial";
import { previewScene, restoreScene, restoreSceneOnLeave } from "@/services/scenesService";
import { useToastStore } from "@/stores/toastStore";

import { useScenePreview } from "../useScenePreview";

vi.mock("@/services/scenesService", () => ({
  previewScene: vi.fn<() => Promise<void>>(),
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

    expect(restoreScene).toHaveBeenCalledWith({ entityId: SCENE });
    expect(previewScene).toHaveBeenCalledTimes(1);
  });
});

describe("useScenePreview: another entry before HA has answered (Session 271, G3)", () => {
  it.each([
    { button: "Vorschau", press: "togglePreview" as const },
    { button: "Ausprobieren", press: "tryDevice" as const },
  ])("puts the left scene back once „$button“ has landed, and not before", async ({ press }) => {
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    const { preview, fail, goTo } = openPreview();
    void preview[press](LIGHT);
    await flushPromises();

    goTo(OTHER);
    await flushPromises();
    expect(restoreScene).not.toHaveBeenCalled();
    expect(isSceneTrialRunning()).toBe(true);

    request.arrive();
    await flushPromises();
    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE });
    // The new scene shows nothing of it
    expect([preview.isPreviewing.value, preview.trying.size]).toEqual([false, 0]);
    expect(toastTexts()).toEqual([de.scene.toast.restored]);
    expect(fail).not.toHaveBeenCalled();
    expect(isSceneTrialRunning()).toBe(false);
  });

  it("puts back also when HA answered with an error: some devices may have switched", async () => {
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    const { preview, fail, goTo } = openPreview();
    void preview.togglePreview();
    await flushPromises();

    goTo(OTHER);
    const error = new Error("HA");
    request.refuse(error);
    await flushPromises();

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE });
    expect(fail).toHaveBeenCalledExactlyOnceWith(error);
    expect(toastTexts()).toEqual([]);
  });

  it("waits for a live edit on its way", async () => {
    vi.useFakeTimers();
    const { preview, goTo } = openPreview();
    await preview.togglePreview();
    const edit = later();
    vi.mocked(previewScene).mockReturnValueOnce(edit.answer);
    preview.showLive(LIGHT);
    await vi.runAllTimersAsync();
    expect(previewScene).toHaveBeenCalledTimes(2);

    goTo(OTHER);
    await vi.runAllTimersAsync();
    expect(restoreScene).not.toHaveBeenCalled();

    edit.arrive();
    await vi.runAllTimersAsync();
    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE });
  });

  it("back and forth: a new preview is sent only once the first one is undone", async () => {
    const first = later();
    vi.mocked(previewScene).mockReturnValueOnce(first.answer);
    const { preview, goTo } = openPreview();
    void preview.togglePreview();
    await flushPromises();
    goTo(OTHER);
    goTo(SCENE);

    // Another device: the button of the first one still waits for its own answer
    void preview.tryDevice("light.kueche");
    await flushPromises();
    expect(previewScene).toHaveBeenCalledTimes(1);

    first.arrive();
    await flushPromises();
    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE });
    expect(previewScene).toHaveBeenCalledTimes(2);
    expect(vi.mocked(restoreScene).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(previewScene).mock.invocationCallOrder[1] ?? 0,
    );
    expect([...preview.trying]).toEqual(["light.kueche"]);
  });

  it("a preview still waiting for that is not sent any more after leaving once more", async () => {
    const back = later();
    const { preview, goTo } = openPreview();
    await preview.togglePreview();
    vi.mocked(restoreScene).mockReturnValueOnce(back.answer);
    goTo(OTHER);
    void preview.togglePreview();
    await flushPromises();
    goTo(SCENE);

    back.arrive();
    await flushPromises();

    expect(previewScene).toHaveBeenCalledTimes(1);
    expect(preview.isPreviewing.value).toBe(false);
    expect(isSceneTrialRunning()).toBe(false);
  });

  it("logging out right after puts the left scene back too, with the given login", async () => {
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    const { preview, goTo } = openPreview();
    void preview.togglePreview();
    await flushPromises();
    goTo(OTHER);
    close?.(); // an automation is shown now: the editor is gone

    const back = putSceneTrialBack(KEY);
    request.arrive();
    await back;

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, key: KEY });
  });

  it("the page closes: the shown scene and the one on its way back are both sent", async () => {
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    const { preview, goTo } = openPreview();
    void preview.togglePreview();
    await flushPromises();
    window.dispatchEvent(new Event("pagehide"));
    expect(vi.mocked(restoreSceneOnLeave).mock.calls).toEqual([[SCENE]]);

    goTo(OTHER);
    window.dispatchEvent(new Event("pagehide"));
    expect(vi.mocked(restoreSceneOnLeave).mock.calls).toEqual([[SCENE], [SCENE]]);

    request.arrive();
    await flushPromises();
    window.dispatchEvent(new Event("pagehide"));
    expect(restoreSceneOnLeave).toHaveBeenCalledTimes(2);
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
