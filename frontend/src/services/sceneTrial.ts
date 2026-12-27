/**
 * A scene shown on the devices ("Vorschau", "Ausprobieren") that somebody else has to end: before
 * the login of HomeAce's own container ends, the devices go back to how they were
 * (docs/features/docker-login.md). The scene editor says how; at most one is open per tab.
 */
export type SceneTrial = {
  isRunning: () => boolean;
  /** Puts the devices back with this login's key; the editor itself says how it went. */
  putBack: (key: string | null) => Promise<void>;
};

/** Longer nobody waits for HA: the login then ends or changes all the same. */
export const PUT_BACK_MS = 3_000;

let trial: SceneTrial | null = null;

/** @returns Takes it back, when the editor goes away. */
export function provideSceneTrial(next: SceneTrial): () => void {
  trial = next;

  return () => {
    if (trial === next) trial = null;
  };
}

export function isSceneTrialRunning(): boolean {
  return trial?.isRunning() ?? false;
}

/** Ends this tab's trial, if one runs; never fails and never takes longer than {@link PUT_BACK_MS}. */
export async function putSceneTrialBack(key: string | null): Promise<void> {
  if (!trial?.isRunning()) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PUT_BACK_MS);
  });
  await Promise.race([trial.putBack(key).catch(() => undefined), limit]);
  clearTimeout(timer);
}
