import { randomBytes } from "node:crypto";

import { isSameToken } from "../common/utils/same-token";
import { AUTH_LIMITS, AUTH_TIMING, SECRET_BYTES } from "./auth.constants";

/** A login start: `state` travels through HA, `browserKey` stays in this browser's cookie. */
export type LoginStart = { state: string; browserKey: string };

type PendingLogin = { browserKey: string; expiresAt: number };

const MINUTE_MS = 60_000;

/** A fresh random secret, URL-safe. */
export function createSecret(): string {
  return randomBytes(SECRET_BYTES).toString("base64url");
}

/**
 * Login starts waiting for HA to send the browser back. Each `state` counts once, only within
 * {@link AUTH_TIMING.stateTtlMs} and only together with the cookie of the browser that started it.
 * Without a valid state no code is ever sent on to HA: junk at the callback cannot get HomeAce's
 * address banned there.
 */
export class LoginStates {
  private readonly pending = new Map<string, PendingLogin>();
  /** Start times of the last minute, for {@link AUTH_LIMITS.loginStartsPerMinute}. */
  private recentStarts: number[] = [];

  /** @returns The new start, or null while too many are open or started (try again later). */
  create(now: number): LoginStart | null {
    this.dropExpired(now);
    this.recentStarts = this.recentStarts.filter((time) => now - time < MINUTE_MS);

    const isFull = this.pending.size >= AUTH_LIMITS.pendingStates;
    const isTooFast = this.recentStarts.length >= AUTH_LIMITS.loginStartsPerMinute;
    if (isFull || isTooFast) return null;

    const start = { state: createSecret(), browserKey: createSecret() };
    this.pending.set(start.state, {
      browserKey: start.browserKey,
      expiresAt: now + AUTH_TIMING.stateTtlMs,
    });
    this.recentStarts.push(now);

    return start;
  }

  /**
   * Uses up a state: true only for a known, unexpired state with the cookie of its own browser. A
   * wrong cookie uses it up as well, so nobody can try cookies against one state.
   */
  consume({ state, browserKey, now }: { state: string; browserKey: string; now: number }): boolean {
    const login = this.pending.get(state);
    if (!login) return false;

    this.pending.delete(state);
    const isInTime = now < login.expiresAt;

    return isInTime && isSameToken({ given: browserKey, expected: login.browserKey });
  }

  private dropExpired(now: number): void {
    for (const [state, login] of this.pending) {
      if (now >= login.expiresAt) this.pending.delete(state);
    }
  }
}
