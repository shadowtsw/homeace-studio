// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { putSceneTrialBack } from "@/services/sceneTrial";
import {
  previewScene,
  restoreScene,
  restoreSceneOnLeave,
  type PreviewSceneOptions,
  type ScenePreview,
} from "@/services/scenesService";
import type { SceneEntities } from "@/stores/draftsStore";
import { useToastStore } from "@/stores/toastStore";

import { useScenePreview } from "../useScenePreview";

vi.mock("@/services/scenesService", () => ({
  previewScene: vi.fn<(options: PreviewSceneOptions) => Promise<ScenePreview>>(),
  restoreScene: vi.fn<() => Promise<void>>(),
  restoreSceneOnLeave: vi.fn<() => void>(),
}));

const SCENE = "scene.abend";
const OTHER = "scene.morgen";
const LIGHT = "light.flur";
const PIN = "input_text.pin";
/** The backend showed every device. */
const ALL: ScenePreview = { leftOut: [] };
const KEY = "k".repeat(43);

let close: (() => void) | null = null;

/** An answer of HA that arrives, or fails, only when the test says so. */
function later<Answer = ScenePreview>(value = ALL as Answer) {
  let arrive!: () => void;
  let refuse!: (reason: Error) => void;
  const answer = new Promise<Answer>((resolve, reject) => {
    arrive = () => resolve(value);
    refuse = reject;
  });
  return { answer, arrive, refuse };
}

/** The trial of the given preview (the first without a number), as it was sent. */
const trialOf = (index = 0): string => vi.mocked(previewScene).mock.calls[index]?.[0].trialId ?? "";

/** The page closes: whether a trial still goes back with the last request. */
function hasTrialOnLeaving(): boolean {
  vi.mocked(restoreSceneOnLeave).mockClear();
  window.dispatchEvent(new Event("pagehide"));
  return vi.mocked(restoreSceneOnLeave).mock.calls.length > 0;
}

const toastTexts = (): string[] => useToastStore().toasts.map((toast) => toast.text);

/** The preview of "scene.abend" with one light. `goTo` opens another scene, as the editor does. */
function openPreview({ more = {} }: { more?: SceneEntities } = {}) {
  let preview!: ReturnType<typeof useScenePreview>;
  const values: SceneEntities = { [LIGHT]: { state: "on" }, ...more };
  const fail = vi.fn<(error: unknown) => void>();
  let shownScene = SCENE;
  const editor = mount(
    defineComponent({
      setup() {
        preview = useScenePreview({
          sceneId: () => shownScene,
          entities: () => ({ ...values }),
          nameOf: (id) => (id === PIN ? "PIN" : "Flur"),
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
  /** The user drags the brightness, as the editor tells it. */
  const drag = (brightness: number): void => {
    values[LIGHT] = { state: "on", brightness };
    preview.showLive(LIGHT);
  };
  return { preview, fail, goTo, drag };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(previewScene).mockReset().mockResolvedValue(ALL);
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

    await putSceneTrialBack(KEY);

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({
      entityId: SCENE,
      trialId: trialOf(),
      key: KEY,
    });
    expect(preview.trying.size).toBe(0);
    expect(hasTrialOnLeaving()).toBe(false);
    expect(useToastStore().toasts.map((toast) => toast.text)).toContain(de.scene.toast.restored);
  });

  it("counts a preview still on its way: the backend puts back what it switches", async () => {
    vi.mocked(previewScene).mockReturnValue(later().answer);
    const { preview } = openPreview();
    void preview.togglePreview();

    await putSceneTrialBack(KEY);

    expect(restoreScene).toHaveBeenCalledTimes(1);
    expect(preview.isPreviewing.value).toBe(false);
    expect(hasTrialOnLeaving()).toBe(false);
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
    expect(hasTrialOnLeaving()).toBe(true);
  });

  it("has nothing to put back once the editor is closed", async () => {
    const { preview } = openPreview();
    await preview.togglePreview();

    close?.();
    await flushPromises();

    expect(hasTrialOnLeaving()).toBe(false);
  });
});

describe("useScenePreview: a hidden value HomeAce no longer reads after its restart", () => {
  const NOTE =
    "„PIN“ bleibt, wie es ist: HomeAce wurde neu gestartet und kennt den verdeckten Wert nicht mehr. " +
    "Nach dem Neuladen der Seite geht es wieder.";
  const more = { [PIN]: { homeace_hidden_state: "b2xk" } };
  const toasts = () => useToastStore().toasts.map(({ text, detail }) => ({ text, detail }));

  beforeEach(() => vi.mocked(previewScene).mockResolvedValue({ leftOut: [PIN] }));

  it("shows the other devices and says which one stays as it is", async () => {
    const { preview } = openPreview({ more });
    await preview.togglePreview();

    expect(preview.isPreviewing.value).toBe(true);
    expect(toasts()).toEqual([{ text: "Vorschau: Ein Gerät zeigt jetzt die Szene", detail: NOTE }]);
  });

  it("does not claim to try that device alone, and has nothing to put back", async () => {
    const { preview } = openPreview({ more });
    await preview.tryDevice(PIN);

    expect(preview.trying.size).toBe(0);
    expect(toasts()).toEqual([{ text: NOTE, detail: undefined }]);
    expect(hasTrialOnLeaving()).toBe(false);
  });

  it("names it once during a preview, not again with every edit", async () => {
    vi.useFakeTimers();
    vi.mocked(previewScene).mockResolvedValueOnce(ALL);
    const { preview } = openPreview({ more });
    await preview.togglePreview();
    useToastStore().toasts = [];

    preview.showAgain();
    await vi.advanceTimersByTimeAsync(1);
    expect(toasts()).toEqual([{ text: NOTE, detail: undefined }]);
    useToastStore().toasts = [];

    preview.showAgain();
    await vi.advanceTimersByTimeAsync(1);
    expect(toasts()).toEqual([]);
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

describe("useScenePreview: the slider and the way back (Session 273)", () => {
  /** What HA was told, in order: the brightness of a preview, or "back". */
  function heard(): unknown[] {
    const calls = [
      ...vi.mocked(previewScene).mock.calls.map(([{ entities }], index) => ({
        order: vi.mocked(previewScene).mock.invocationCallOrder[index] ?? 0,
        what: entities[LIGHT]?.brightness,
      })),
      ...vi.mocked(restoreScene).mock.invocationCallOrder.map((order) => ({ order, what: "back" })),
    ];
    return calls.sort((a, b) => a.order - b.order).map(({ what }) => what);
  }

  beforeEach(() => void vi.useFakeTimers());

  it.each([
    { button: "Vorschau", press: "togglePreview" as const },
    { button: "Ausprobieren", press: "tryDevice" as const },
  ])("dragged while $button is on its way: the device follows (S1)", async ({ press }) => {
    const { preview, drag } = openPreview();
    drag(10);
    const request = later();
    vi.mocked(previewScene).mockReturnValueOnce(request.answer);
    void preview[press](LIGHT);

    drag(200);
    await vi.runAllTimersAsync();
    request.arrive();
    await vi.runAllTimersAsync();

    expect(heard()).toEqual([10, 200]);
  });

  it.each([
    { button: "Vorschau beenden", press: "togglePreview" as const },
    { button: "Zurück", press: "tryDevice" as const },
  ])("dragged, at once $button: nothing is sent after the way back (S4)", async ({ press }) => {
    const { preview, drag } = openPreview();
    drag(10);
    await preview[press](LIGHT);
    const back = later<void>();
    vi.mocked(restoreScene).mockReturnValueOnce(back.answer);

    drag(100);
    void preview[press](LIGHT);
    await flushPromises();
    drag(150);
    await vi.runAllTimersAsync();
    back.arrive();
    await vi.runAllTimersAsync();

    expect(heard()).toEqual([10, "back"]);
  });

  it("„Zurück“ of one device waits for its live edit on its way (S4)", async () => {
    const { preview, drag } = openPreview();
    drag(10);
    await preview.tryDevice(LIGHT);
    const edit = later();
    vi.mocked(previewScene).mockReturnValueOnce(edit.answer);
    drag(100);
    await vi.runAllTimersAsync();

    void preview.tryDevice(LIGHT);
    await flushPromises();
    expect(heard()).toEqual([10, 100]);
    edit.arrive();
    await flushPromises();

    expect(heard()).toEqual([10, 100, "back"]);
  });

  it("a preview that failed goes back on leaving: some devices may have switched (S5)", async () => {
    vi.mocked(previewScene).mockRejectedValueOnce(new Error("HA"));
    const { preview, fail, goTo } = openPreview();
    await preview.togglePreview();
    expect(fail).toHaveBeenCalledTimes(1);
    expect(preview.isPreviewing.value).toBe(false);

    goTo(OTHER);
    await flushPromises();

    expect(restoreScene).toHaveBeenCalledExactlyOnceWith({ entityId: SCENE, trialId: trialOf() });
    expect(toastTexts()).toEqual([de.scene.toast.restored]);
  });
});

describe("useScenePreview: another entry before HA has answered (Session 271, G3)", () => {
  it.each([
    { button: "Vorschau", press: "togglePreview" as const },
    { button: "Ausprobieren", press: "tryDevice" as const },
  ])("puts the left scene back at once, $button lands later", async ({ press }) => {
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
    expect(hasTrialOnLeaving()).toBe(false);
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
    const back = later<void>();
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
