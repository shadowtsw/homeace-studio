import { useEventListener } from "@vueuse/core";
import { onScopeDispose, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";

import { previewScene, restoreScene, restoreSceneOnLeave } from "@/services/scenesService";
import { provideSceneTrial } from "@/services/sceneTrial";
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
  /** Live edits that wait, and previews on their way to HA. */
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const underWay = new Set<Promise<void>>();

  const isShown = (deviceId: string): boolean => isPreviewing.value || trying.has(deviceId);
  const isShowingAny = (): boolean => isPreviewing.value || trying.size > 0;
  const valueOf = (deviceId: string): SceneEntities => ({
    [deviceId]: entities()[deviceId] ?? {},
  });

  function show(shown: SceneEntities): Promise<void> {
    const request = previewScene({ entityId: sceneId(), entities: shown });
    underWay.add(request);
    void request.catch(() => undefined).finally(() => underWay.delete(request));

    return request;
  }

  function forgetPending(): void {
    pending.forEach((timer) => clearTimeout(timer));
    pending.clear();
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
    try {
      if (isPreviewing.value) {
        await restoreScene({ entityId: sceneId() });
        isPreviewing.value = false;
        trying.clear();
        toasts.show({ text: t("scene.toast.restored") });
      } else {
        const shown = entities();
        await show(shown);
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
    const name = nameOf(deviceId);

    try {
      if (trying.has(deviceId)) {
        await restoreScene({ entityId: sceneId(), entityIds: [deviceId] });
        trying.delete(deviceId);
        toasts.show({ text: t("scene.toast.triedBack", { name }) });
      } else {
        await show(valueOf(deviceId));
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

    await restoreScene({ entityId: sceneId(), entityIds: [deviceId] }).catch(fail);
    trying.delete(deviceId);
  }

  /** The values changed as a whole (discarded, undone): a running preview shows them. */
  function showAgain(): void {
    if (isPreviewing.value) show(entities()).catch(fail);
  }

  /** Leaving the scene: the devices go back to how they were. */
  function leave(leftSceneId: string): void {
    forgetPending();
    if (!isShowingAny()) return;

    isPreviewing.value = false;
    trying.clear();
    restoreScene({ entityId: leftSceneId })
      .then(() => toasts.show({ text: t("scene.toast.restored") }))
      .catch(fail);
  }

  /**
   * The login ends while the devices are shown (HomeAce's own container): they go back first. A
   * preview still on its way would land after that, so it is waited for.
   */
  async function putBack(key: string | null): Promise<void> {
    forgetPending();
    await Promise.allSettled(underWay);

    try {
      await restoreScene({ entityId: sceneId(), key });
      isPreviewing.value = false;
      trying.clear();
      toasts.show({ text: t("scene.toast.restored") });
    } catch (error) {
      fail(error);
    }
  }
  onScopeDispose(
    provideSceneTrial({ isRunning: () => isShowingAny() || underWay.size > 0, putBack }),
  );

  // A normal request would be cancelled when the page closes; sendBeacon still gets through.
  useEventListener(window, "pagehide", () => {
    if (isShowingAny()) restoreSceneOnLeave(sceneId());
  });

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
