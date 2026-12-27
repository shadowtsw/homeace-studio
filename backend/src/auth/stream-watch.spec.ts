import { EventEmitter } from "node:events";

import type { Response } from "express";

import { AUTH_TIMING } from "./auth.constants";
import type { AuthService } from "./auth.service";
import { HaLoginUnreachableError } from "./repositories/login.repository";
import type { SessionEndHandler } from "./session-ends";
import type { AuthSession } from "./session-store";
import { watchStream } from "./stream-watch";

const SESSION = { id: "sid", key: "skey" };

function setUp(confirm: AuthService["confirmSession"] = () => Promise.resolve({} as AuthSession)) {
  let onEnd: SessionEndHandler = () => undefined;
  const stopWatching = jest.fn();
  // Plain functions, not methods: the tests hand them to expect() on their own
  const confirmSession = jest.fn(confirm);
  const watchEnd = jest.fn((options: { onEnd: SessionEndHandler }) => {
    onEnd = options.onEnd;
    return stopWatching;
  });
  const auth = { confirmSession, watchEnd } as unknown as AuthService;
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
    const auth = { watchEnd, confirmSession: jest.fn() } as unknown as AuthService;
    const response = Object.assign(new EventEmitter(), { destroyed: true, destroy: jest.fn() });

    watchStream({ auth, response: response as unknown as Response, session: SESSION });

    expect(watchEnd).not.toHaveBeenCalled();
  });
});
