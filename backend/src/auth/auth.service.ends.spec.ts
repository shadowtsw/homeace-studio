import { Logger } from "@nestjs/common";

import type { AuthConfig } from "./auth-config";
import { AUTH_LIMITS, AUTH_TIMING, LOGIN_PROBLEM } from "./auth.constants";
import { AuthService } from "./auth.service";
import type { HaLoginRepository, HaLoginUser, HaTokens } from "./repositories/login.repository";
import type { AuthSession } from "./session-store";

const CONFIG: AuthConfig = {
  clientId: "http://nas:8099/",
  redirectUri: "http://nas:8099/api/auth/callback",
  haPublicUrl: "http://ha.example:8123",
  haUrl: "http://ha:8123",
  isSecure: false,
};
const ADMIN: HaLoginUser = { id: "user-admin", name: "Anna", isAdmin: true };
const DAY_MS = 24 * 60 * 60_000;

function setUp() {
  const clock = { time: 1_000_000, now: () => clock.time };
  let issued = 0;
  const ha = {
    exchangeCode: jest.fn<Promise<HaTokens | null>, [string]>(() => {
      issued += 1;
      return Promise.resolve({
        accessToken: `access-${issued}`,
        refreshToken: `refresh-${issued}`,
      });
    }),
    refreshAccess: jest.fn<Promise<string | null>, [string]>().mockResolvedValue("access-x"),
    currentUser: jest.fn<Promise<HaLoginUser | null>, [string]>().mockResolvedValue(ADMIN),
    revoke: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
    clearFailedLogins: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
  } satisfies HaLoginRepository;
  const service = new AuthService(CONFIG, ha, clock);

  const logIn = async (previousSessionId: string | null = null): Promise<AuthSession> => {
    const start = service.startLogin();
    if (start === LOGIN_PROBLEM.busy) throw new Error("busy");
    const { state, browserKey } = start;
    const result = await service.finishLogin({ code: "c", state, browserKey, previousSessionId });
    if (typeof result === "string") throw new Error(result);
    return result;
  };
  const watch = (session: AuthSession) => {
    const onEnd = jest.fn();
    service.watchEnd({ sessionId: session.id, onEnd });
    return onEnd;
  };

  return { clock, ha, service, logIn, watch };
}

beforeAll(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
});

describe("AuthService: open streams hear when their session ends (Session 260 F2)", () => {
  it("on logout", async () => {
    const { service, logIn, watch } = setUp();
    const session = await logIn();
    const onEnd = watch(session);

    await service.logout({ id: session.id, key: session.key });

    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("when the recheck finds no admin", async () => {
    const { clock, ha, service, logIn, watch } = setUp();
    const session = await logIn();
    const onEnd = watch(session);
    ha.currentUser.mockResolvedValue({ ...ADMIN, isAdmin: false });
    clock.time += AUTH_TIMING.recheckMs;

    expect(await service.findSession({ id: session.id, key: session.key })).toBeNull();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("when its 7 days are over, found by the next request", async () => {
    const { clock, ha, service, logIn, watch } = setUp();
    const session = await logIn();
    const onEnd = watch(session);
    clock.time += AUTH_TIMING.sessionMs;

    expect(await service.findSession({ id: session.id, key: session.key })).toBeNull();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(ha.revoke).toHaveBeenCalledWith("refresh-1");
  });

  it("when room is made for a new login (the oldest unused one goes)", async () => {
    const { clock, logIn, watch } = setUp();
    const oldest = await logIn();
    const onEnd = watch(oldest);
    // A minute apart: login starts are limited per minute
    for (let count = 1; count < AUTH_LIMITS.sessions; count += 1) {
      clock.time += 60_000;
      await logIn();
    }
    expect(onEnd).not.toHaveBeenCalled();

    clock.time += 60_000;
    await logIn();

    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("stops telling a watcher that stopped waiting", async () => {
    const { service, logIn } = setUp();
    const session = await logIn();
    const onEnd = jest.fn();
    const stop = service.watchEnd({ sessionId: session.id, onEnd });

    stop();
    await service.logout({ id: session.id, key: session.key });

    expect(onEnd).not.toHaveBeenCalled();
  });
});

describe("AuthService: a session ends 7 days after the login (owner 27.12.2026)", () => {
  it("also when it is used every day", async () => {
    const { clock, service, logIn } = setUp();
    const session = await logIn();
    for (let day = 1; day < 7; day += 1) {
      clock.time += DAY_MS;
      expect(await service.findSession({ id: session.id, key: session.key })).toBe(session);
    }

    clock.time += DAY_MS;

    expect(await service.findSession({ id: session.id, key: session.key })).toBeNull();
  });

  describe("when nobody asks any more", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("on its own: the stream closes and the login at HA ends, one session after the other", async () => {
      const { clock, ha, logIn, watch } = setUp();
      const pass = (ms: number): void => {
        clock.time += ms;
        jest.advanceTimersByTime(ms);
      };
      const onFirstEnd = watch(await logIn());
      pass(DAY_MS);
      const onSecondEnd = watch(await logIn());

      pass(AUTH_TIMING.sessionMs - DAY_MS - 1);
      expect(onFirstEnd).not.toHaveBeenCalled();
      pass(1);
      expect(onFirstEnd).toHaveBeenCalledTimes(1);
      expect(ha.revoke.mock.calls).toEqual([["refresh-1"]]);
      expect(onSecondEnd).not.toHaveBeenCalled();

      pass(DAY_MS);
      expect(onSecondEnd).toHaveBeenCalledTimes(1);
      expect(ha.revoke).toHaveBeenLastCalledWith("refresh-2");
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});

describe("AuthService: a logout during a running recheck wins (Session 260 F5)", () => {
  it("lets no request through after the logout", async () => {
    const { clock, ha, service, logIn } = setUp();
    const session = await logIn();
    clock.time += AUTH_TIMING.recheckMs;
    let answerRefresh: (token: string) => void = () => undefined;
    ha.refreshAccess.mockReturnValueOnce(new Promise((resolve) => (answerRefresh = resolve)));

    const request = service.findSession({ id: session.id, key: session.key });
    await service.logout({ id: session.id, key: session.key });
    answerRefresh("access-late");

    expect(await request).toBeNull();
  });
});

describe("AuthService: a new login ends the browser's earlier session (Session 260 F6)", () => {
  it("ends it here and at HA, and tells its streams", async () => {
    const { ha, service, logIn, watch } = setUp();
    const earlier = await logIn();
    const onEnd = watch(earlier);

    const current = await logIn(earlier.id);

    expect(service.sessionByCookie(earlier.id)).toBeNull();
    expect(service.sessionByCookie(current.id)).toBe(current);
    expect(ha.revoke).toHaveBeenCalledWith("refresh-1");
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("keeps the earlier session when the new login does not work", async () => {
    const { ha, service, logIn } = setUp();
    const earlier = await logIn();
    ha.currentUser.mockResolvedValueOnce({ ...ADMIN, isAdmin: false });

    await expect(logIn(earlier.id)).rejects.toThrow(LOGIN_PROBLEM.notAdmin);

    expect(service.sessionByCookie(earlier.id)).toBe(earlier);
  });

  it("ignores a cookie of no session of its own (another container on the same host)", async () => {
    const { ha, logIn } = setUp();

    await logIn("not-a-session-here");

    expect(ha.revoke).not.toHaveBeenCalled();
  });
});
