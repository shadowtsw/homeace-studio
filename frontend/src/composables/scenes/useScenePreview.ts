import { onScopeDispose, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";

import { previewScene, restoreScene, type PreviewSceneOptions } from "@/services/scenesService";
import { bringSceneBack, provideSceneTrial, scenesAreBack } from "@/services/sceneTrial";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import type { SceneEntities } from "@/stores/draftsStore";
import { useToastStore } from "@/stores/toastStore";

/** Live edits during a preview wait this long, so a dragged slider does not flood HA. */
const PREVIEW_DELAY_MS = 250;

type ScenePreviewOptions = {
  /** The scene shown right now. */
  sceneId: () => string;
  /** What the scene sets now, in row order. */
  entities: () => SceneEntities;
  nameOf: (deviceId: string) => string;
  fail: (error: unknown) => void;
};

/**
 * One stay in a scene, with its previews on their way to HA (each says whether it was sent). What
 * still runs when the user leaves the scene must not touch the next one.
 */
type Visit = { underWay: Set<Promise<boolean>> };

const newVisit = (): Visit => ({ underWay: new Set() });

/**
 * "Vorschau" (the whole scene) and "Ausprobieren" (one device) switch the devices on purpose. The
 * backend keeps how they were; leaving the scene or closing the page puts them back.
 */
export function useScenePreview({ sceneId, entities, nameOf, fail }: ScenePreviewOptions) {
  const { t } = useI18n();
  const toasts = useToastStore();
  const busy = useBusyStore();

  const isPreviewing = ref(false);
  /** Devices shown on their own with "Ausprobieren". */
  const trying = reactive(new Set<string>());
  /** Live edits that wait. */
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  let visit = newVisit();

  const isShown = (deviceId: string): boolean => isPreviewing.value || trying.has(deviceId);
  const isShowingAny = (): boolean => isPreviewing.value || trying.size > 0;
  const valueOf = (deviceId: string): SceneEntities => ({
    [deviceId]: entities()[deviceId] ?? {},
  });

  function show(shown: SceneEntities): Promise<boolean> {
    const { underWay } = visit;
    const request = sendWhenBack({ entityId: sceneId(), entities: shown });
    underWay.add(request);
    void request.catch(() => undefined).finally(() => underWay.delete(request));

    return request;
  }

  /** @returns Whether it was sent: not when the user left while a scene from before went back. */
  async function sendWhenBack(options: PreviewSceneOptions): Promise<boolean> {
    const here = visit;
    await scenesAreBack();
    if (here !== visit) return false;

    await previewScene(options);
    return true;
  }

  function forgetPending(): void {
    pending.forEach((timer) => clearTimeout(timer));
    pending.clear();
  }

  function forgetShown(): void {
    isPreviewing.value = false;
    trying.clear();
  }

  /** An edit of a device that is shown right now goes to HA after a short wait. */
  function showLive(deviceId: string): void {
    if (!isShown(deviceId)) return;

    clearTimeout(pending.get(deviceId));
    pending.set(
      deviceId,
      setTimeout(() => {
        pending.delete(deviceId);
        show(valueOf(deviceId)).catch(fail);
      }, PREVIEW_DELAY_MS),
    );
  }

  async function togglePreview(): Promise<void> {
    await busy.track(BUSY_KEY.scenePreview(sceneId()), togglePreviewNow);
  }

  async function togglePreviewNow(): Promise<void> {
    const here = visit;

    try {
      if (isPreviewing.value) {
        await restoreScene({ entityId: sceneId() });
        if (here !== visit) return;
        forgetShown();
        toasts.show({ text: t("scene.toast.restored") });
      } else {
        const shown = entities();
        await show(shown);
        if (here !== visit) return;
        isPreviewing.value = true;
        trying.clear();
        toasts.show({ text: t("scene.toast.previewOn", Object.keys(shown).length) });
      }
    } catch (error) {
      fail(error);
    }
  }

  async function tryDevice(deviceId: string): Promise<void> {
    await busy.track(BUSY_KEY.sceneTry(deviceId), () => tryDeviceNow(deviceId));
  }

  async function tryDeviceNow(deviceId: string): Promise<void> {
    const here = visit;
    const name = nameOf(deviceId);

    try {
      if (trying.has(deviceId)) {
        await restoreScene({ entityId: sceneId(), entityIds: [deviceId] });
        if (here !== visit) return;
        trying.delete(deviceId);
        toasts.show({ text: t("scene.toast.triedBack", { name }) });
      } else {
        await show(valueOf(deviceId));
        if (here !== visit) return;
        trying.add(deviceId);
        toasts.show({ text: t("scene.toast.tried", { name }) });
      }
    } catch (error) {
      fail(error);
    }
  }

  /** A device leaves the scene: if it is shown, it goes back to how it was. */
  async function restoreDevice(deviceId: string): Promise<void> {
    if (!isShown(deviceId)) return;

    const here = visit;
    clearTimeout(pending.get(deviceId));
    pending.delete(deviceId);
    await restoreScene({ entityId: sceneId(), entityIds: [deviceId] }).catch(fail);
    if (here === visit) trying.delete(deviceId);
  }

  /** The values changed as a whole (discarded, undone): a running preview shows them. */
  function showAgain(): void {
    if (isPreviewing.value) show(entities()).catch(fail);
  }

  /**
   * Leaving the scene: the devices go back to how they were, also those a preview still on its way
   * to HA is about to switch. Even one HA answered with an error may have switched some of them.
   */
  function leave(leftSceneId: string): void {
    const underWay = [...visit.underWay];
    const wasShown = isShowingAny();
    visit = newVisit();
    forgetPending();
    forgetShown();
    if (!wasShown && underWay.length === 0) return;

    bringBack({ leftSceneId, underWay, wasShown }).catch(fail);
  }

  async function bringBack(left: {
    leftSceneId: string;
    underWay: Promise<boolean>[];
    wasShown: boolean;
  }): Promise<void> {
    await bringSceneBack({ entityId: left.leftSceneId, underWay: left.underWay });

    const sent = await Promise.allSettled(left.underWay);
    const wasSent = sent.some((preview) => preview.status === "fulfilled" && preview.value);
    if (left.wasShown || wasSent) toasts.show({ text: t("scene.toast.restored") });
  }

  /**
   * The login ends while the devices are shown (HomeAce's own container): they go back first. A
   * preview still on its way would land after that, so it is waited for.
   */
  async function putBack(key: string | null): Promise<void> {
    const here = visit;
    const entityId = sceneId();
    forgetPending();
    await Promise.allSettled(here.underWay);

    try {
      await restoreScene({ entityId, key });
      if (here !== visit) return;
      forgetShown();
      toasts.show({ text: t("scene.toast.restored") });
    } catch (error) {
      fail(error);
    }
  }
  onScopeDispose(
    provideSceneTrial({
      isRunning: () => isShowingAny() || visit.underWay.size > 0,
      sceneId,
      putBack,
    }),
  );

  return {
    isPreviewing,
    trying,
    showLive,
    togglePreview,
    tryDevice,
    restoreDevice,
    showAgain,
    leave,
  };
}
