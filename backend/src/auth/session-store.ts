import { AUTH_LIMITS, AUTH_TIMING } from "./auth.constants";
import { createSecret } from "./login-states";

/**
 * One login. Kept in memory only: a restart logs everybody out, and HA's refresh token never lands
 * on a disk or in a backup. HA remembers its own login, so logging in again is one click.
 */
export type AuthSession = {
  /** The cookie half. */
  id: string;
  /** The header half, which only HomeAce's own page can read. */
  key: string;
  userId: string;
  userName: string;
  /** HA's refresh token: renews the access token for the 5-minute recheck. Never logged or sent. */
  refreshToken: string;
  lastUsedAt: number;
  checkedAt: number;
};

export type NewSessionOptions = {
  userId: string;
  userName: string;
  refreshToken: string;
  now: number;
};

/** Told about every session the store lets go on its own, so its login at HA ends too. */
export type DroppedSessionHandler = (session: AuthSession) => void;

/** The sessions, with their limits: idle ones expire, the oldest unused one goes when full. */
export class SessionStore {
  private readonly sessions = new Map<string, AuthSession>();

  constructor(private readonly onDropped: DroppedSessionHandler) {}

  /** Always a new ID and key, also for a browser that had a session before (no session fixation). */
  create({ userId, userName, refreshToken, now }: NewSessionOptions): AuthSession {
    this.dropIdle(now);
    if (this.sessions.size >= AUTH_LIMITS.sessions) this.dropOldestUnused();

    const session: AuthSession = {
      id: createSecret(),
      key: createSecret(),
      userId,
      userName,
      refreshToken,
      lastUsedAt: now,
      checkedAt: now,
    };
    this.sessions.set(session.id, session);

    return session;
  }

  /** The session of a cookie, or null when there is none or it was idle too long. */
  find({ id, now }: { id: string; now: number }): AuthSession | null {
    const session = this.sessions.get(id);
    if (!session) return null;

    if (this.isIdle({ session, now })) {
      this.drop(session);
      return null;
    }

    return session;
  }

  /** Removes a session on purpose (logout, no admin any more); the caller ends its login at HA. */
  delete(id: string): AuthSession | null {
    const session = this.sessions.get(id) ?? null;
    this.sessions.delete(id);

    return session;
  }

  private isIdle({ session, now }: { session: AuthSession; now: number }): boolean {
    return now - session.lastUsedAt >= AUTH_TIMING.sessionIdleMs;
  }

  private dropIdle(now: number): void {
    for (const session of [...this.sessions.values()]) {
      if (this.isIdle({ session, now })) this.drop(session);
    }
  }

  private dropOldestUnused(): void {
    let oldest: AuthSession | null = null;
    for (const session of this.sessions.values()) {
      if (!oldest || session.lastUsedAt < oldest.lastUsedAt) oldest = session;
    }
    if (oldest) this.drop(oldest);
  }

  private drop(session: AuthSession): void {
    this.sessions.delete(session.id);
    this.onDropped(session);
  }
}
