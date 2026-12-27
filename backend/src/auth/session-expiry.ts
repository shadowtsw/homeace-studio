import { AUTH_TIMING } from "./auth.constants";
import type { AuthClock } from "./auth.service";
import type { SessionStore } from "./session-store";
import { timerWaitMs } from "./timer-wait";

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
      timerWaitMs({ dueInMs: endsInMs, atMostMs: AUTH_TIMING.sessionMs }),
    );
    this.timer.unref();
  }
}
