import { EventEmitter } from "node:events";

import { Logger } from "@nestjs/common";
import type { Response } from "express";

import type { AuthConfig } from "./auth-config";
import { AUTH_TIMING, LOGIN_PROBLEM } from "./auth.constants";
import { AuthService } from "./auth.service";
import {
  HaLoginUnreachableError,
  type HaLoginRepository,
  type HaLoginUser,
  type HaTokens,
} from "./repositories/login.repository";
import type { SessionEndHandler } from "./session-ends";
import type { AuthSession } from "./session-store";
import { watchStream } from "./stream-watch";

const SESSION = { id: "sid", key: "skey" };

function setUp(
  confirm: AuthService["confirmSession"] = () => Promise.resolve({} as AuthSession),
  dueInMs: AuthService["recheckDueInMs"] = () => AUTH_TIMING.recheckMs,
) {
  let onEnd: SessionEndHandler = () => undefined;
  const stopWatching = jest.fn();
  // Plain functions, not methods: the tests hand them to expect() on their own
  const confirmSession = jest.fn(confirm);
  const watchEnd = jest.fn((options: { onEnd: SessionEndHandler }) => {
    onEnd = options.onEnd;
    return stopWatching;
  });
  const recheckDueInMs = jest.fn(dueInMs);
  const auth = { confirmSession, recheckDueInMs, watchEnd } as unknown as AuthService;
  const response = Object.assign(new EventEmitter(), {
    destroyed: false,
    destroy: jest.fn(() => {
      response.destroyed = true;
      response.emit("close");
    }),
  });
  watchStream({ auth, response: response as unknown as Response, session: SESSION });

  return { confirmSession, response, stopWatching, endSession: () => onEnd() };
}

/** Lets the timer's check settle. */
async function tick(ms: number): Promise<void> {
  await jest.advanceTimersByTimeAsync(ms);
}

describe("watchStream (Session 260 F2)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("closes the stream when its session ends", () => {
    const { response, stopWatching, endSession } = setUp();

    endSession();

    expect(response.destroy).toHaveBeenCalled();
    expect(stopWatching).toHaveBeenCalled();
  });

  it("checks when the session's recheck is due, counted from the last one (Session 263 G3)", async () => {
    // Opened 4:59 after the last check at HA: the stream asks 1 s later, not 5 min after opening
    let dueInMs = 1_000;
    const { confirmSession, response } = setUp(undefined, () => dueInMs);

    await tick(999);
    expect(confirmSession).not.toHaveBeenCalled();
    dueInMs = AUTH_TIMING.recheckMs;
    await tick(1);
    expect(confirmSession).toHaveBeenCalledTimes(1);

    // Then the next one is due 5 min after this one
    await tick(AUTH_TIMING.recheckMs - 1);
    expect(confirmSession).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(confirmSession).toHaveBeenCalledTimes(2);
    expect(response.destroy).not.toHaveBeenCalled();
  });

  it("never waits less than a second, even when the check is overdue", async () => {
    const { confirmSession } = setUp(undefined, () => 0);

    await tick(999);
    expect(confirmSession).not.toHaveBeenCalled();
    await tick(1);
    expect(confirmSession).toHaveBeenCalledTimes(1);
  });

  it("closes at once when the session is already gone", () => {
    const { confirmSession, response } = setUp(undefined, () => null);

    expect(response.destroy).toHaveBeenCalled();
    expect(confirmSession).not.toHaveBeenCalled();
  });

  it("checks the session every 5 minutes and keeps the stream while it holds", async () => {
    const { confirmSession, response } = setUp();

    await tick(AUTH_TIMING.recheckMs - 1);
    expect(confirmSession).not.toHaveBeenCalled();
    await tick(1);

    expect(confirmSession).toHaveBeenCalledWith({ id: "sid", key: "skey" });
    expect(response.destroy).not.toHaveBeenCalled();
  });

  it("closes it when the check finds the session gone (idle, no admin)", async () => {
    const { response } = setUp(() => Promise.resolve(null));

    await tick(AUTH_TIMING.recheckMs);

    expect(response.destroy).toHaveBeenCalled();
  });

  it("closes it while HA cannot confirm the login: the page then hears 503", async () => {
    const { response } = setUp(() => Promise.reject(new HaLoginUnreachableError("down")));

    await tick(AUTH_TIMING.recheckMs);

    expect(response.destroy).toHaveBeenCalled();
  });

  it("stops checking and waiting once the browser closed the stream", async () => {
    const { confirmSession, response, stopWatching } = setUp();

    response.emit("close");
    await tick(AUTH_TIMING.recheckMs * 2);

    expect(stopWatching).toHaveBeenCalled();
    expect(confirmSession).not.toHaveBeenCalled();
  });

  it("does not watch a stream the browser left during the session check", () => {
    const watchEnd = jest.fn();
    const auth = {
      watchEnd,
      confirmSession: jest.fn(),
      recheckDueInMs: jest.fn(),
    } as unknown as AuthService;
    const response = Object.assign(new EventEmitter(), { destroyed: true, destroy: jest.fn() });

    watchStream({ auth, response: response as unknown as Response, session: SESSION });

    expect(watchEnd).not.toHaveBeenCalled();
  });
});

describe("watchStream with the real AuthService (Session 263 G3)", () => {
  const CONFIG: AuthConfig = {
    clientId: "http://nas:8099/",
    redirectUri: "http://nas:8099/api/auth/callback",
    haPublicUrl: "http://ha.example:8123",
    haUrl: "http://ha:8123",
    isSecure: false,
  };
  const ADMIN: HaLoginUser = { id: "user-admin", name: "Anna", isAdmin: true };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("stops the states within 5 min of the last check after the admin right is taken away", async () => {
    // The fake timers move Date.now too: one clock for the service and the stream's timer
    const ha = {
      exchangeCode: jest.fn<Promise<HaTokens | null>, [string]>().mockResolvedValue({
        accessToken: "access",
        refreshToken: "refresh",
      }),
      refreshAccess: jest.fn<Promise<string | null>, [string]>().mockResolvedValue("access-x"),
      currentUser: jest.fn<Promise<HaLoginUser | null>, [string]>().mockResolvedValue(ADMIN),
      revoke: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
    } satisfies HaLoginRepository;
    const auth = new AuthService(CONFIG, ha, { now: () => Date.now() });
    const start = auth.startLogin();
    if (start === LOGIN_PROBLEM.busy) throw new Error("busy");
    const session = await auth.finishLogin({ ...start, code: "c", previousSessionId: null });
    if (typeof session === "string") throw new Error(session);

    // The stream opens 4:59 after the login (the last check), then the admin right goes
    await tick(AUTH_TIMING.recheckMs - 1_000);
    const response = Object.assign(new EventEmitter(), {
      destroyed: false,
      destroy: jest.fn(() => {
        response.emit("close");
      }),
    });
    watchStream({ auth, response: response as unknown as Response, session });
    ha.currentUser.mockResolvedValue({ ...ADMIN, isAdmin: false });

    await tick(999);
    expect(response.destroy).not.toHaveBeenCalled();
    await tick(1);

    expect(response.destroy).toHaveBeenCalled();
    expect(ha.currentUser).toHaveBeenCalledTimes(2);
  });
});
