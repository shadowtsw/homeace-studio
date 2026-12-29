import type { LoginRef } from "../../auth/request-login";

/** Enough for every open tab; an older one only loses its protection against a late preview. */
const MAX_TRIALS = 200;
const MAX_ENDED_LOGINS = 200;

export type TrialRef = {
  sceneId: string;
  /**
   * One trial of one page, named by the page. Missing from a page opened before the update: all
   * such trials of the scene then count as one.
   */
  trialId?: string;
};

export type EndLoginOptions = {
  login: LoginRef;
  /** Whether a session still counts, by its ID. */
  isAlive: (sessionId: string) => boolean;
};

export type Trial = {
  id: string;
  /** The login its last preview came with; none inside HA and in the demo. */
  login?: LoginRef;
  /** Devices with a preview on its way, and which one is the newest: older ones are skipped. */
  claims: Map<string, number>;
  /** Ended as a whole: a preview that arrives after its own way back switches nothing. */
  hasEnded: boolean;
};

/** The trials the pages told about, the latest ones, and which logins are over. */
export class TrialList {
  private readonly trials = new Map<string, Trial>();
  /** A preview the session guard let through just before the logout must not start after it. */
  private readonly endedLogins = new Set<string>();

  of({ sceneId, trialId }: TrialRef): Trial {
    const id = trialId ?? `scene:${sceneId}`;
    const trial: Trial = this.trials.get(id) ?? { id, claims: new Map(), hasEnded: false };
    // Set anew: the map keeps the order of the last use, for the limit
    this.trials.delete(id);
    this.trials.set(id, trial);
    dropOldest(this.trials, MAX_TRIALS);

    return trial;
  }

  /** @returns Whether a preview that comes with this login may still start. */
  isOpen({ trial, login }: { trial: Trial; login: LoginRef | undefined }): boolean {
    return !trial.hasEnded && !(login && this.endedLogins.has(login.sessionId));
  }

  /**
   * Ends the trials of a login. Also those of an earlier login of the same user that is over by now
   * ("Neu anmelden" while a scene was shown); anybody else's go on.
   */
  endOf({ login, isAlive }: EndLoginOptions): Trial[] {
    this.endedLogins.add(login.sessionId);
    dropOldest(this.endedLogins, MAX_ENDED_LOGINS);

    const own = [...this.trials.values()].filter(
      (trial) =>
        trial.login?.sessionId === login.sessionId ||
        (trial.login?.userId === login.userId && !isAlive(trial.login.sessionId)),
    );
    for (const trial of own) trial.hasEnded = true;
    return own;
  }
}

/** Maps and sets keep the order things came in. */
function dropOldest(
  kept: { size: number; keys: () => Iterable<string>; delete: (key: string) => boolean },
  max: number,
): void {
  for (const oldest of kept.keys()) {
    if (kept.size <= max) return;
    kept.delete(oldest);
  }
}
