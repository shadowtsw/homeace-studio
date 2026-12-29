import { Logger } from "@nestjs/common";

import type { AuthConfig } from "./auth-config";
import { AUTH_LIMITS, AUTH_TIMING, LOGIN_PROBLEM } from "./auth.constants";
import { AuthService } from "./auth.service";
import {
  HaLoginUnreachableError,
  type HaLoginRepository,
  type HaLoginUser,
  type HaTokens,
} from "./repositories/login.repository";
import type { AuthSession } from "./session-store";

const CONFIG: AuthConfig = {
  clientId: "http://nas:8099/",
  redirectUri: "http://nas:8099/api/auth/callback",
  haPublicUrl: "http://ha.example:8123",
  haUrl: "http://ha:8123",
  isSecure: false,
};
const ADMIN: HaLoginUser = { id: "user-admin", name: "Anna", isAdmin: true };
const TOKENS = { accessToken: "access-1", refreshToken: "refresh-1" };

function setUp() {
  const clock = { time: 1_000_000, now: () => clock.time };
  // Plain function fields, not methods: the tests hand them to expect() on their own
  const ha = {
    exchangeCode: jest.fn<Promise<HaTokens | null>, [string]>().mockResolvedValue(TOKENS),
    refreshAccess: jest.fn<Promise<string | null>, [string]>().mockResolvedValue("access-2"),
    currentUser: jest.fn<Promise<HaLoginUser | null>, [string]>().mockResolvedValue(ADMIN),
    revoke: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
    clearFailedLogins: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
  } satisfies HaLoginRepository;
  const service = new AuthService(CONFIG, ha, clock);

  const startAndFinish = async (previousSessionId: string | null = null): Promise<AuthSession> => {
    const start = service.startLogin();
    if (start === LOGIN_PROBLEM.busy) throw new Error("busy");
    const { state, browserKey } = start;
    const result = await service.finishLogin({
      code: "code",
      state,
      browserKey,
      previousSessionId,
    });
    if (typeof result === "string") throw new Error(result);
    return result;
  };

  return { clock, ha, service, startAndFinish };
}

let warn: jest.SpyInstance;

beforeAll(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
});
beforeEach(() => warn.mockClear());

describe("AuthService login", () => {
  it("names the brake in the log once, however many logins are started", () => {
    const { service } = setUp();
    const starts = Array.from({ length: 30 }, () => service.startLogin());

    expect(starts.filter((start) => start === LOGIN_PROBLEM.busy)).toHaveLength(10);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Refused to start a login"));
  });

  it("sends the browser to HA's page with HomeAce's own client ID and callback", () => {
    const { service } = setUp();
    const start = service.startLogin();
    if (start === LOGIN_PROBLEM.busy) throw new Error("busy");
    const url = new URL(start.authorizeUrl);

    expect(url.origin + url.pathname).toBe("http://ha.example:8123/auth/authorize");
    expect(url.searchParams.get("client_id")).toBe(CONFIG.clientId);
    expect(url.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("state")).toBe(start.state);
  });

  it("makes a session for an admin", async () => {
    const { ha, startAndFinish } = setUp();
    const session = await startAndFinish();

    expect(session.userId).toBe(ADMIN.id);
    expect(session.userName).toBe("Anna");
    expect(ha.exchangeCode).toHaveBeenCalledWith("code");
  });

  it("never sends a code to HA without a valid state (no junk counted against HomeAce)", async () => {
    const { ha, service } = setUp();
    const result = await service.finishLogin({
      code: "junk",
      state: "forged",
      browserKey: "x",
      previousSessionId: null,
    });

    expect(result).toBe(LOGIN_PROBLEM.expired);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Refused a way back"));
    expect(ha.exchangeCode).not.toHaveBeenCalled();
  });

  it("refuses a user who is no admin and ends that login at HA", async () => {
    const { ha, service } = setUp();
    ha.currentUser.mockResolvedValue({ ...ADMIN, isAdmin: false });
    const start = service.startLogin();
    if (start === LOGIN_PROBLEM.busy) throw new Error("busy");
    const { state, browserKey } = start;

    const result = await service.finishLogin({
      code: "c",
      state,
      browserKey,
      previousSessionId: null,
    });

    expect(result).toBe(LOGIN_PROBLEM.notAdmin);
    expect(ha.revoke).toHaveBeenCalledWith(TOKENS.refreshToken);
  });

  it("says 'failed' when HA refuses the code or cannot be reached", async () => {
    const { ha, service } = setUp();
    const finish = async () => {
      const start = service.startLogin();
      if (start === LOGIN_PROBLEM.busy) throw new Error("busy");
      const { state, browserKey } = start;
      return service.finishLogin({ code: "c", state, browserKey, previousSessionId: null });
    };

    ha.exchangeCode.mockResolvedValueOnce(null);
    expect(await finish()).toBe(LOGIN_PROBLEM.failed);

    ha.exchangeCode.mockRejectedValueOnce(new HaLoginUnreachableError("down"));
    expect(await finish()).toBe(LOGIN_PROBLEM.failed);
  });
});

describe("AuthService: codes HA refuses", () => {
  function setUpRefusing() {
    const made = setUp();
    made.ha.exchangeCode.mockResolvedValue(null);
    const finish = async () => {
      const start = made.service.startLogin();
      if (start === LOGIN_PROBLEM.busy) return start;
      const { state, browserKey } = start;
      return made.service.finishLogin({ code: "c", state, browserKey, previousSessionId: null });
    };
    return { ...made, finish };
  }

  it("starts no further login after a few, says why, and lets one more through later", async () => {
    const { clock, ha, service, finish } = setUpRefusing();
    for (let count = 0; count < AUTH_LIMITS.refusedCodes; count += 1) {
      expect(await finish()).toBe(LOGIN_PROBLEM.failed);
    }

    expect(service.startLogin()).toBe(LOGIN_PROBLEM.busy);
    expect(ha.exchangeCode).toHaveBeenCalledTimes(AUTH_LIMITS.refusedCodes);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("refused a login code"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("No new logins"));

    clock.time += AUTH_TIMING.refusedCodeMs;
    ha.exchangeCode.mockResolvedValue(TOKENS);
    expect(await finish()).toMatchObject({ userId: ADMIN.id });
  });

  it("keeps who is logged in", async () => {
    const { ha, service, startAndFinish, finish } = setUpRefusing();
    ha.exchangeCode.mockResolvedValueOnce(TOKENS);
    const session = await startAndFinish();
    for (let count = 0; count < 10; count += 1) await finish();

    expect(await service.findSession({ id: session.id, key: session.key })).toBe(session);
  });
});

describe("AuthService sessions", () => {
  it("needs both halves: the cookie alone or a wrong key is no session", async () => {
    const { service, startAndFinish } = setUp();
    const session = await startAndFinish();

    expect(await service.findSession({ id: session.id, key: session.key })).toBe(session);
    expect(await service.findSession({ id: session.id, key: "wrong" })).toBeNull();
    expect(await service.findSession({ id: "other", key: session.key })).toBeNull();
  });

  it("does not ask HA again before the recheck is due", async () => {
    const { clock, ha, service, startAndFinish } = setUp();
    const session = await startAndFinish();
    clock.time += AUTH_TIMING.recheckMs - 1;

    await service.findSession({ id: session.id, key: session.key });

    expect(ha.refreshAccess).not.toHaveBeenCalled();
  });

  it("ends the session when the user is no admin any more (recheck after 5 min)", async () => {
    const { clock, ha, service, startAndFinish } = setUp();
    const session = await startAndFinish();
    ha.currentUser.mockResolvedValue({ ...ADMIN, isAdmin: false });
    clock.time += AUTH_TIMING.recheckMs;

    expect(await service.findSession({ id: session.id, key: session.key })).toBeNull();
    expect(ha.revoke).toHaveBeenCalledWith(TOKENS.refreshToken);
    expect(service.sessionByCookie(session.id)).toBeNull();
  });

  it("ends the session when HA refuses the refresh (user deactivated, login deleted)", async () => {
    const { clock, ha, service, startAndFinish } = setUp();
    const session = await startAndFinish();
    ha.refreshAccess.mockResolvedValue(null);
    clock.time += AUTH_TIMING.recheckMs;

    expect(await service.findSession({ id: session.id, key: session.key })).toBeNull();
    // HA counted its refusal as a failed login
    expect(ha.clearFailedLogins).toHaveBeenCalledTimes(1);
  });

  it("lets nobody in while HA cannot be asked, but keeps the session for later", async () => {
    const { clock, ha, service, startAndFinish } = setUp();
    const session = await startAndFinish();
    ha.refreshAccess.mockRejectedValueOnce(new HaLoginUnreachableError("down"));
    clock.time += AUTH_TIMING.recheckMs;

    await expect(service.findSession({ id: session.id, key: session.key })).rejects.toThrow(
      HaLoginUnreachableError,
    );
    expect(await service.findSession({ id: session.id, key: session.key })).toBe(session);
  });

  it("asks HA once for parallel requests", async () => {
    const { clock, ha, service, startAndFinish } = setUp();
    const session = await startAndFinish();
    clock.time += AUTH_TIMING.recheckMs;

    await Promise.all([
      service.findSession({ id: session.id, key: session.key }),
      service.findSession({ id: session.id, key: session.key }),
    ]);

    expect(ha.refreshAccess).toHaveBeenCalledTimes(1);
  });

  it("logs out with both halves only, and ends the login at HA", async () => {
    const { ha, service, startAndFinish } = setUp();
    const session = await startAndFinish();

    expect(await service.logout({ id: session.id, key: "wrong" })).toBe(false);
    expect(await service.logout({ id: session.id, key: session.key })).toBe(true);
    expect(ha.revoke).toHaveBeenCalledWith(TOKENS.refreshToken);
    expect(service.sessionByCookie(session.id)).toBeNull();
  });

  it("exchanges a one-time code only with the cookie of its own session, once", async () => {
    const { service, startAndFinish } = setUp();
    const session = await startAndFinish();
    const other = await startAndFinish();

    const planted = service.createLoginCode(session);
    expect(service.redeemLoginCode({ id: other.id, code: planted })).toBeNull();

    const code = service.createLoginCode(session);
    expect(service.redeemLoginCode({ id: session.id, code })).toBe(session);
    expect(service.redeemLoginCode({ id: session.id, code })).toBeNull();
  });

  it("gives nothing for a code whose session has ended meanwhile", async () => {
    const { service, startAndFinish } = setUp();
    const session = await startAndFinish();
    const code = service.createLoginCode(session);

    await service.logout({ id: session.id, key: session.key });

    expect(service.redeemLoginCode({ id: session.id, code })).toBeNull();
  });

  it("is off without a configuration", () => {
    const { ha, clock } = setUp();
    const service = new AuthService(null, ha, clock);

    expect(service.isEnabled).toBe(false);
    expect(() => service.startLogin()).toThrow("HOMEACE_URL");
  });
});
