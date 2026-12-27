import type { AuthClock } from "./auth.service";
import type { SessionStore } from "./session-store";

/** A timer that fires a little early finds nothing over yet and waits again, never in a busy loop. */
const MIN_WAIT_MS = 1_000;

/**
 * Ends sessions at their fixed end even when nobody asks any more (owner 27.12.2026): the store
 * refuses one that is over at the next request, but a closed browser asks for nothing, and its login
 * at HA would live on. One timer, always for the session that ends next.
 */
export class SessionExpiry {
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly sessions: SessionStore,
    private readonly clock: AuthClock,
  ) {}

  /** After every login; does nothing while the timer runs, since an earlier session ends first. */
  schedule(): void {
    if (this.timer) return;
    const endsInMs = this.sessions.nextEndInMs(this.clock.now());
    if (endsInMs === null) return;

    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        this.sessions.dropOver(this.clock.now());
        this.schedule();
      },
      Math.max(endsInMs, MIN_WAIT_MS),
    );
    this.timer.unref();
  }
}
