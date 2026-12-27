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
  /** The session ends a fixed time after this, however much it is used. */
  createdAt: number;
  /** Only decides who goes when the store is full. */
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

/**
 * The sessions, with their limits: each ends {@link AUTH_TIMING.sessionMs} after its login, and the
 * one unused longest goes when the store is full.
 */
export class SessionStore {
  private readonly sessions = new Map<string, AuthSession>();

  constructor(private readonly onDropped: DroppedSessionHandler) {}

  /** Always a new ID and key, also for a browser that had a session before (no session fixation). */
  create({ userId, userName, refreshToken, now }: NewSessionOptions): AuthSession {
    this.dropOver(now);
    if (this.sessions.size >= AUTH_LIMITS.sessions) this.dropOldestUnused();

    const session: AuthSession = {
      id: createSecret(),
      key: createSecret(),
      userId,
      userName,
      refreshToken,
      createdAt: now,
      lastUsedAt: now,
      checkedAt: now,
    };
    this.sessions.set(session.id, session);

    return session;
  }

  /** The session of a cookie, or null when there is none or its time is over. */
  find({ id, now }: { id: string; now: number }): AuthSession | null {
    const session = this.sessions.get(id);
    if (!session) return null;

    if (this.isOver({ session, now })) {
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

  /** Lets every session go whose time is over; each is told to the handler. */
  dropOver(now: number): void {
    for (const session of [...this.sessions.values()]) {
      if (this.isOver({ session, now })) this.drop(session);
    }
  }

  /** Milliseconds until the next session ends (0 when one is over already), null without any. */
  nextEndInMs(now: number): number | null {
    // The map keeps the order of the logins and all last equally long: the first one ends first
    const [first] = this.sessions.values();

    return first ? Math.max(0, first.createdAt + AUTH_TIMING.sessionMs - now) : null;
  }

  private isOver({ session, now }: { session: AuthSession; now: number }): boolean {
    return now - session.createdAt >= AUTH_TIMING.sessionMs;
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
