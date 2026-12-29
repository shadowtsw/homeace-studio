import { Inject, Injectable, Logger } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { shortId } from "../common/utils/short-id";
import { RareWarning } from "../common/utils/rare-warning";
import { isSameToken } from "../common/utils/same-token";
import type { AuthConfig } from "./auth-config";
import {
  AUTH_CLOCK,
  AUTH_CONFIG,
  AUTH_LIMITS,
  AUTH_TIMING,
  HA_LOGIN_REPOSITORY,
  LOGIN_PROBLEM,
  type LoginProblem,
} from "./auth.constants";
import { CodeExchange } from "./code-exchange";
import { LoginCodes } from "./login-codes";
import { LoginStates } from "./login-states";
import { HaLoginUnreachableError, type HaLoginRepository } from "./repositories/login.repository";
import { SessionEnds, type SessionEndHandler } from "./session-ends";
import { SessionExpiry } from "./session-expiry";
import { SessionStore, type AuthSession } from "./session-store";

/** The time, injected so tests never depend on the wall clock. */
export type AuthClock = { now: () => number };

export type StartedLogin = { authorizeUrl: string; state: string; browserKey: string };

export type FinishLoginOptions = {
  code: string;
  state: string;
  browserKey: string;
  /** The session cookie this browser still sends, if any: it ends once the new login is done. */
  previousSessionId: string | null;
};

export type FindSessionOptions = { id: string; key: string };

/**
 * Login with Home Assistant for HomeAce in its own container: HA's login page, HA's user, only
 * admins, rechecked every 5 minutes, no way in while HA cannot be asked.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly brakeWarning = new RareWarning(this.logger);
  private readonly returnWarning = new RareWarning(this.logger);
  private readonly states = new LoginStates();
  private readonly codes = new LoginCodes();
  private readonly codeExchange: CodeExchange;
  private readonly sessions = new SessionStore((session) => this.dropped(session));
  private readonly ends = new SessionEnds();
  private readonly expiry: SessionExpiry;
  /** Running rechecks by session ID: parallel requests wait for the same one. */
  private readonly rechecks = new Map<string, Promise<boolean>>();

  constructor(
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig | null,
    @Inject(HA_LOGIN_REPOSITORY) private readonly ha: HaLoginRepository,
    @Inject(AUTH_CLOCK) private readonly clock: AuthClock,
  ) {
    this.expiry = new SessionExpiry(this.sessions, clock);
    this.codeExchange = new CodeExchange({ ha, clock, logger: this.logger });
  }

  /** Only with HOMEACE_URL; the app inside HA and the demo never log in here. */
  get isEnabled(): boolean {
    return this.config !== null;
  }

  /** @returns Where to send the browser, or "busy" while too many logins are open or were refused. */
  startLogin(): StartedLogin | typeof LOGIN_PROBLEM.busy {
    const config = this.requireConfig();
    if (this.codeExchange.isClosed()) return LOGIN_PROBLEM.busy;

    const now = this.clock.now();
    const start = this.states.create(now);
    if (!start) {
      this.brakeWarning.warn({
        line:
          `Refused to start a login: more than ${AUTH_LIMITS.loginStartsPerMinute} in a minute or ` +
          `${AUTH_LIMITS.pendingStates} open ones. Who is logged in works on`,
        now,
      });
      return LOGIN_PROBLEM.busy;
    }

    const query = new URLSearchParams({
      response_type: "code",
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      state: start.state,
    });

    return {
      authorizeUrl: `${config.haPublicUrl}/auth/authorize?${query.toString()}`,
      state: start.state,
      browserKey: start.browserKey,
    };
  }

  /**
   * HA sent the browser back. The code goes to HA only with a valid state of this browser.
   *
   * @returns The new session, or why there is none.
   */
  async finishLogin({
    code,
    state,
    browserKey,
    previousSessionId,
  }: FinishLoginOptions): Promise<AuthSession | LoginProblem> {
    if (!this.states.consume({ state, browserKey, now: this.clock.now() })) {
      return this.refuseReturn();
    }

    let result: AuthSession | LoginProblem;
    try {
      result = await this.sessionFromCode(code);
    } catch (error) {
      if (!(error instanceof HaLoginUnreachableError)) throw error;
      this.logger.warn(error.message);
      return LOGIN_PROBLEM.failed;
    }
    if (typeof result !== "string" && previousSessionId) {
      await this.endReplaced({ previousId: previousSessionId, currentId: result.id });
    }

    return result;
  }

  /** A way back from HA that is too late, used up, made up or from another browser. */
  refuseReturn(): LoginProblem {
    this.returnWarning.warn({
      line:
        "Refused a way back from Home Assistant's login page: too late, used already, or not " +
        "started in this browser",
      now: this.clock.now(),
    });

    return LOGIN_PROBLEM.expired;
  }

  /** The one-time code the page exchanges for the key half of its new session. */
  createLoginCode(session: AuthSession): string {
    return this.codes.create({ sessionId: session.id, now: this.clock.now() });
  }

  /** The session of cookie and one-time code; null when either is missing, wrong or used up. */
  redeemLoginCode({ id, code }: { id: string; code: string }): AuthSession | null {
    const isValid = this.codes.consume({ code, sessionId: id, now: this.clock.now() });

    return isValid ? this.sessionByCookie(id) : null;
  }

  /**
   * The browser logged in again while its cookie still named a session (Session 260 F6): that one
   * ends here and at HA, so "Neu anmelden" does not pile up logins in HA's profile. The cookie alone
   * is enough, since it came along with this browser's own completed login.
   */
  private async endReplaced({
    previousId,
    currentId,
  }: {
    previousId: string;
    currentId: string;
  }): Promise<void> {
    if (previousId === currentId) return;
    const session = this.sessions.delete(previousId);
    if (!session) return;

    this.ends.ended(session.id);
    this.logger.log(`Replaced an earlier session of user ${shortId(session.userId)}`);
    await this.revokeQuietly(session.refreshToken);
  }

  private async sessionFromCode(code: string): Promise<AuthSession | LoginProblem> {
    const tokens = await this.codeExchange.exchange(code);
    if (typeof tokens === "string") return tokens;

    const user = await this.ha.currentUser(tokens.accessToken);
    if (!user) return LOGIN_PROBLEM.failed;
    if (!user.isAdmin) {
      this.logger.warn(`Login refused: user ${shortId(user.id)} is no admin in Home Assistant`);
      await this.revokeQuietly(tokens.refreshToken);
      return LOGIN_PROBLEM.notAdmin;
    }

    this.logger.log(`Logged in: user ${shortId(user.id)}`);

    const session = this.sessions.create({
      userId: user.id,
      userName: user.name,
      refreshToken: tokens.refreshToken,
      now: this.clock.now(),
    });
    this.expiry.schedule();

    return session;
  }

  /**
   * The session of a request with both halves, rechecked at HA when due; an open live stream asks
   * with it every few minutes too.
   *
   * @returns The session, or null (no session, wrong key, its time is over, no admin any more).
   * @throws HaLoginUnreachableError when a due recheck cannot ask HA: nobody gets in then.
   */
  async findSession({ id, key }: FindSessionOptions): Promise<AuthSession | null> {
    const session = this.sessionByHalves({ id, key });
    if (!session) return null;

    const now = this.clock.now();
    if (now - session.checkedAt >= AUTH_TIMING.recheckMs) {
      const isStillAdmin = await this.recheckOnce(session);
      // Logged out or replaced while HA was being asked (Session 260 F5)
      if (!isStillAdmin || this.sessionByCookie(id) !== session) return null;
      session.checkedAt = now;
    }
    session.lastUsedAt = now;

    return session;
  }

  /**
   * When the next check at HA is due for this session, counted from its last one (whoever asked):
   * an open live stream waits exactly this long (Session 263 G3).
   *
   * @returns Milliseconds, 0 when due now; null when the session is gone.
   */
  recheckDueInMs(id: string): number | null {
    const session = this.sessionByCookie(id);
    if (!session) return null;

    return Math.max(0, session.checkedAt + AUTH_TIMING.recheckMs - this.clock.now());
  }

  /**
   * Calls `onEnd` once when the session ends: logout, no admin any more, 7 days over, room made,
   * replaced.
   *
   * @returns Stops waiting.
   */
  watchEnd({ sessionId, onEnd }: { sessionId: string; onEnd: SessionEndHandler }): () => void {
    return this.ends.watch({ sessionId, onEnd });
  }

  /** The session of the cookie alone: only to know that it lives, never to give anything out. */
  sessionByCookie(id: string): AuthSession | null {
    return this.sessions.find({ id, now: this.clock.now() });
  }

  /** The session of both halves, without asking HA. */
  sessionByHalves({ id, key }: FindSessionOptions): AuthSession | null {
    const session = this.sessionByCookie(id);

    return session && isSameToken({ given: key, expected: session.key }) ? session : null;
  }

  /**
   * Ends a session here and its login at HA. Needs both halves like every change, but no recheck:
   * logging out works while HA is away.
   *
   * @returns false when there is no such session or the key does not match.
   */
  async logout(halves: FindSessionOptions): Promise<boolean> {
    const session = this.sessionByHalves(halves);
    if (!session) return false;

    this.sessions.delete(session.id);
    this.ends.ended(session.id);
    this.logger.log(`Logged out: user ${shortId(session.userId)}`);
    await this.revokeQuietly(session.refreshToken);

    return true;
  }

  private recheckOnce(session: AuthSession): Promise<boolean> {
    let running = this.rechecks.get(session.id);
    if (!running) {
      running = this.recheck(session).finally(() => this.rechecks.delete(session.id));
      this.rechecks.set(session.id, running);
    }

    return running;
  }

  /** Asks HA whether the user is still active and an admin; ends the session when not. */
  private async recheck(session: AuthSession): Promise<boolean> {
    const accessToken = await this.ha.refreshAccess(session.refreshToken);
    const user = accessToken ? await this.ha.currentUser(accessToken) : null;
    const isStillAdmin = user !== null && user.isAdmin && user.id === session.userId;
    if (isStillAdmin) return true;

    this.logger.warn(`Session ended: user ${shortId(session.userId)} is no active admin any more`);
    this.sessions.delete(session.id);
    this.ends.ended(session.id);
    await this.revokeQuietly(session.refreshToken);
    if (user === null) await this.clearFailedLoginsQuietly();

    return false;
  }

  /** HA counted its refusal as a failed login: several sessions ending so must not add up to a ban. */
  private async clearFailedLoginsQuietly(): Promise<void> {
    try {
      await this.ha.clearFailedLogins();
    } catch (error) {
      this.logger.warn(`Could not log in to clear failed logins: ${logError(error)}`);
    }
  }

  /** A session the store let go (7 days over, full): its streams close, its login at HA ends too. */
  private dropped(session: AuthSession): void {
    this.ends.ended(session.id);
    void this.revokeQuietly(session.refreshToken);
  }

  /** Revoking is tidying up: when HA is away, its own expiry ends the token later. */
  private async revokeQuietly(refreshToken: string): Promise<void> {
    try {
      await this.ha.revoke(refreshToken);
    } catch (error) {
      this.logger.warn(`Could not end a login at Home Assistant: ${logError(error)}`);
    }
  }

  private requireConfig(): AuthConfig {
    if (!this.config) throw new Error("Login with Home Assistant is off (no HOMEACE_URL)");

    return this.config;
  }
}
