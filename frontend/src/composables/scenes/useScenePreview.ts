import { onScopeDispose, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";

import { previewScene, restoreScene, restoreSceneOnLeave } from "@/services/scenesService";
import { provideSceneTrial } from "@/services/sceneTrial";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import type { SceneEntities } from "@/stores/draftsStore";
import { useToastStore } from "@/stores/toastStore";
import { randomId } from "@/utils/randomId";

import { useSceneLeftOut } from "./useSceneLeftOut";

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
 * One stay in a scene, up to its way back, with its previews on their way to HA. What still runs
 * when the user leaves the scene must not touch the next one. The backend keeps the order: it knows
 * by `trialId` which previews belong to a way back, so nothing here waits for them.
 */
type Visit = {
  trialId: string;
  underWay: Set<Promise<unknown>>;
  /** Devices sent to HA and not brought back, also when HA answered with an error. */
  switched: Set<string>;
  /** Shown as soon as HA answers: an edit until then goes there too. */
  starting: Set<string>;
  /** On their way back: an edit meanwhile would switch them again. */
  goingBack: Set<string>;
};

const newVisit = (): Visit => ({
  trialId: randomId(),
  underWay: new Set(),
  switched: new Set(),
  starting: new Set(),
  goingBack: new Set(),
});

/**
 * "Vorschau" (the whole scene) and "Ausprobieren" (one device) switch the devices on purpose. The
 * backend keeps how they were; leaving the scene or closing the page puts them back.
 */
export function useScenePreview({ sceneId, entities, nameOf, fail }: ScenePreviewOptions) {
  const { t } = useI18n();
  const toasts = useToastStore();
  const busy = useBusyStore();
  const notes = useSceneLeftOut({ nameOf });

  const isPreviewing = ref(false);
  /** Devices shown on their own with "Ausprobieren". */
  const trying = reactive(new Set<string>());
  /** Live edits that wait. */
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  let visit = newVisit();

  const isRunning = (): boolean => visit.switched.size > 0;
  /** Whether an edit of the device goes to HA right away. */
  const isLive = (deviceId: string): boolean =>
    (isPreviewing.value || trying.has(deviceId) || visit.starting.has(deviceId)) &&
    !visit.goingBack.has(deviceId);
  const valueOf = (deviceId: string): SceneEntities => ({
    [deviceId]: entities()[deviceId] ?? {},
  });

  /** @returns The devices the backend left as they are. */
  function show(shown: SceneEntities): Promise<string[]> {
    const { trialId, underWay, switched } = visit;
    const first = Object.keys(shown).filter((id) => !switched.has(id));
    first.forEach((id) => switched.add(id));
    const request = previewScene({ entityId: sceneId(), trialId, entities: shown }).then(
      ({ leftOut }) => {
        for (const id of leftOut) if (first.includes(id)) switched.delete(id);
        return leftOut;
      },
    );
    underWay.add(request);
    void request.catch(() => undefined).finally(() => underWay.delete(request));

    return request;
  }

  /** An edit, or all values anew, while the devices are shown. */
  function update(shown: SceneEntities): void {
    const here = visit;
    show(shown)
      .then((leftOut) => {
        if (here === visit) notes.tellNew(leftOut);
      })
      .catch(fail);
  }

  /** "Vorschau" or "Ausprobieren", answers like `show`. */
  async function start(shown: SceneEntities): Promise<string[]> {
    const { starting } = visit;
    const deviceIds = Object.keys(shown);
    deviceIds.forEach((id) => starting.add(id));
    try {
      return await show(shown);
    } finally {
      deviceIds.forEach((id) => starting.delete(id));
    }
  }

  function forgetPending(): void {
    pending.forEach((timer) => clearTimeout(timer));
    pending.clear();
  }

  function forgetShown(): void {
    isPreviewing.value = false;
    trying.clear();
  }

  /** The devices are back, or about to be: whatever comes next is a trial of its own. */
  function startAnew(): void {
    visit = newVisit();
    notes.forget();
    forgetPending();
    forgetShown();
  }

  /** An edit of a device that is shown right now goes to HA after a short wait. */
  function showLive(deviceId: string): void {
    if (!isLive(deviceId)) return;

    clearTimeout(pending.get(deviceId));
    pending.set(
      deviceId,
      setTimeout(() => {
        pending.delete(deviceId);
        if (isLive(deviceId)) update(valueOf(deviceId));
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
        await restoreAll(null);
        if (here !== visit) return;
        startAnew();
        toasts.show({ text: t("scene.toast.restored") });
      } else {
        const shown = entities();
        const leftOut = await start(shown);
        if (here !== visit) return;
        const count = Object.keys(shown).length - leftOut.length;
        if (count === 0 && leftOut.length > 0) return notes.tell(leftOut);
        isPreviewing.value = true;
        trying.clear();
        const detail = notes.textOf(leftOut);
        toasts.show({ text: t("scene.toast.previewOn", count), detail, isLong: Boolean(detail) });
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
        await restoreOne(deviceId);
        if (here !== visit) return;
        trying.delete(deviceId);
        toasts.show({ text: t("scene.toast.triedBack", { name }) });
      } else {
        const leftOut = await start(valueOf(deviceId));
        if (here !== visit) return;
        if (leftOut.length > 0) return notes.tell(leftOut);
        trying.add(deviceId);
        toasts.show({ text: t("scene.toast.tried", { name }) });
      }
    } catch (error) {
      fail(error);
    }
  }

  /** Ends the trial; the backend skips its previews that are still on their way. */
  async function restoreAll(key: string | null): Promise<void> {
    const { trialId, switched, goingBack } = visit;
    forgetPending();
    switched.forEach((id) => goingBack.add(id));
    try {
      await restoreScene({ entityId: sceneId(), trialId, ...(key && { key }) });
    } finally {
      goingBack.clear();
    }
  }

  /** The trial goes on without this device, so its last edit has to be there before. */
  async function restoreOne(deviceId: string): Promise<void> {
    const { trialId, underWay, switched, goingBack } = visit;
    const entityId = sceneId();
    clearTimeout(pending.get(deviceId));
    pending.delete(deviceId);
    goingBack.add(deviceId);
    try {
      await Promise.allSettled(underWay);
      await restoreScene({ entityId, trialId, entityIds: [deviceId] });
      switched.delete(deviceId);
    } finally {
      goingBack.delete(deviceId);
    }
  }

  /** A device leaves the scene: if it was switched, it goes back to how it was. */
  async function restoreDevice(deviceId: string): Promise<void> {
    if (!visit.switched.has(deviceId)) return;

    const here = visit;
    await restoreOne(deviceId).catch(fail);
    if (here === visit) trying.delete(deviceId);
  }

  /** The values changed as a whole (discarded, undone): a running preview shows them. */
  function showAgain(): void {
    if (isPreviewing.value) update(entities());
  }

  /**
   * Leaving the scene: the devices go back to how they were, also those a preview still on its way
   * to HA is about to switch. Even one HA answered with an error may have switched some of them.
   */
  function leave(leftSceneId: string): void {
    if (isRunning()) {
      restoreScene({ entityId: leftSceneId, trialId: visit.trialId })
        .then(() => toasts.show({ text: t("scene.toast.restored") }))
        .catch(fail);
    }
    startAnew();
  }

  /** Another user took over the login of this tab: the devices go back with the new one. */
  async function putBack(key: string | null): Promise<void> {
    const here = visit;

    try {
      await restoreAll(key);
      if (here !== visit) return;
      startAnew();
      toasts.show({ text: t("scene.toast.restored") });
    } catch (error) {
      fail(error);
    }
  }

  /** The page closes: a normal request would be cancelled, this one still gets through. */
  function leavePage(): void {
    if (isRunning()) restoreSceneOnLeave({ entityId: sceneId(), trialId: visit.trialId });
    // The browser may bring the page back from its memory: nothing is shown any more then
    startAnew();
  }

  onScopeDispose(provideSceneTrial({ isRunning, putBack, leavePage }));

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
