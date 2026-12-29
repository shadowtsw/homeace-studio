import { AUTH_LIMITS, AUTH_TIMING } from "./auth.constants";

/**
 * How many login codes HA has refused lately: {@link AUTH_LIMITS.refusedCodes} at once, after that
 * one more every {@link AUTH_TIMING.refusedCodeMs}.
 */
export class RefusedCodes {
  /** When the last of them is forgotten. */
  private forgottenAt = 0;

  /** No further code may go to HA now. */
  isSpent(now: number): boolean {
    return this.waitMs(now) > (AUTH_LIMITS.refusedCodes - 1) * AUTH_TIMING.refusedCodeMs;
  }

  note(now: number): void {
    this.forgottenAt = now + this.waitMs(now) + AUTH_TIMING.refusedCodeMs;
  }

  /** Until all are forgotten; a clock set back never makes it longer than a full count. */
  private waitMs(now: number): number {
    const longest = AUTH_LIMITS.refusedCodes * AUTH_TIMING.refusedCodeMs;
    if (this.forgottenAt - now > longest) this.forgottenAt = now + longest;

    return Math.max(0, this.forgottenAt - now);
  }
}
