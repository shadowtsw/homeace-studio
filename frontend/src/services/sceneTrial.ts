import { restoreScene, restoreSceneOnLeave } from "./scenesService";

/**
 * A scene shown on the devices ("Vorschau", "Ausprobieren") that somebody else has to end: before
 * the login of HomeAce's own container ends, and when the page closes, the devices go back to how
 * they were (docs/features/docker-login.md). The scene editor says how; at most one is open per tab.
 */
export type SceneTrial = {
  /** Shown, or still on its way to the devices. */
  isRunning: () => boolean;
  sceneId: () => string;
  /** Puts the devices back with this login's key; the editor itself says how it went. */
  putBack: (key: string | null) => Promise<void>;
};

/** Longer nobody waits for HA: the login then ends or changes all the same. */
export const PUT_BACK_MS = 3_000;

let trial: SceneTrial | null = null;

type WayBack = {
  /** The login to ask with when it is not this page's own. */
  key?: string | null;
  done: Promise<void>;
};

/** Scenes the user left while shown, on their way back; the editor may be gone by now. */
const waysBack = new Map<string, WayBack>();

/** @returns Takes it back, when the editor goes away. */
export function provideSceneTrial(next: SceneTrial): () => void {
  trial = next;
  // One listener for the page's life, set before anything that ends the login: a scene's way back
  // needs the key a logout forgets (services/logoutOnLeave.ts)
  window.addEventListener("pagehide", bringBackOnLeave);

  return () => {
    if (trial === next) trial = null;
  };
}

export type BringSceneBackOptions = {
  entityId: string;
  /** Its previews still on their way to HA: landing after the way back they would stay. */
  underWay: Promise<unknown>[];
};

/** Puts back the devices of a scene the user left. */
export function bringSceneBack({ entityId, underWay }: BringSceneBackOptions): Promise<void> {
  const wayBack: WayBack = { done: Promise.resolve() };
  const restore = async (): Promise<void> => {
    await Promise.allSettled(underWay);
    try {
      await restoreScene({ entityId, key: wayBack.key });
    } finally {
      if (waysBack.get(entityId) === wayBack) waysBack.delete(entityId);
    }
  };
  wayBack.done = restore();
  waysBack.set(entityId, wayBack);

  return wayBack.done;
}

/**
 * Ends once every scene left so far is back. A new preview waits for it: it would remember what the
 * left scene switched as "how it was before", or be switched off by the late way back.
 */
export async function scenesAreBack(): Promise<void> {
  await Promise.allSettled([...waysBack.values()].map(({ done }) => done));
}

export function isSceneTrialRunning(): boolean {
  return waysBack.size > 0 || (trial?.isRunning() ?? false);
}

/** Ends this tab's trials, if any; never fails and never takes longer than {@link PUT_BACK_MS}. */
export async function putSceneTrialBack(key: string | null): Promise<void> {
  if (!isSceneTrialRunning()) return;

  waysBack.forEach((wayBack) => (wayBack.key = key));
  const open = trial?.isRunning() ? trial.putBack(key).catch(() => undefined) : undefined;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PUT_BACK_MS);
  });
  await Promise.race([Promise.all([open, scenesAreBack()]), limit]);
  clearTimeout(timer);
}

/** The page closes: a normal request would be cancelled, this one still gets through. */
function bringBackOnLeave(): void {
  const scenes = new Set(waysBack.keys());
  if (trial?.isRunning()) scenes.add(trial.sceneId());

  scenes.forEach((entityId) => restoreSceneOnLeave(entityId));
}
