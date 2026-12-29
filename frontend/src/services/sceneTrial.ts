/**
 * A scene shown on the devices ("Vorschau", "Ausprobieren") that somebody else has to end: when the
 * page closes, and when another user's login takes over this tab, the devices go back to how they
 * were (docs/features/docker-login.md). The scene editor says how; at most one is open per tab.
 */
export type SceneTrial = {
  /** Shown, or still on its way to the devices. */
  isRunning: () => boolean;
  /** Puts the devices back with this login's key; the editor itself says how it went. */
  putBack: (key: string | null) => Promise<void>;
  /** The page closes: the last request. */
  leavePage: () => void;
};

/** Longer nobody waits for HA: the login then ends or changes all the same. */
export const PUT_BACK_MS = 3_000;

let trial: SceneTrial | null = null;

const leavePage = (): void => trial?.leavePage();

/** @returns Takes it back, when the editor goes away. */
export function provideSceneTrial(next: SceneTrial): () => void {
  trial = next;
  // One listener for the page's life, set before anything that ends the login: a scene's way back
  // needs the key a logout forgets (services/logoutOnLeave.ts)
  window.addEventListener("pagehide", leavePage);

  return () => {
    if (trial === next) trial = null;
  };
}

export function isSceneTrialRunning(): boolean {
  return trial?.isRunning() ?? false;
}

/** Ends this tab's trial, if any; never fails and never takes longer than {@link PUT_BACK_MS}. */
export async function putSceneTrialBack(key: string | null): Promise<void> {
  if (!trial?.isRunning()) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PUT_BACK_MS);
  });
  await Promise.race([trial.putBack(key).catch(() => undefined), limit]);
  clearTimeout(timer);
}
