import { AUTH_TIMING } from "./auth.constants";
import { SessionExpiry } from "./session-expiry";
import type { SessionStore } from "./session-store";
import { timerWaitMs } from "./timer-wait";

const DAY_MS = 24 * 60 * 60_000;
/** The longest wait `setTimeout` takes; a longer one becomes 1 ms. */
const LONGEST_TIMEOUT_MS = 2 ** 31 - 1;

describe("timerWaitMs (Session 269 F5)", () => {
  it("waits until it is due, at least a second and at most the given time", () => {
    const atMostMs = AUTH_TIMING.recheckMs;

    expect(timerWaitMs({ dueInMs: 60_000, atMostMs })).toBe(60_000);
    expect(timerWaitMs({ dueInMs: 0, atMostMs })).toBe(1_000);
    expect(timerWaitMs({ dueInMs: -5, atMostMs })).toBe(1_000);
    expect(timerWaitMs({ dueInMs: 30 * DAY_MS, atMostMs })).toBe(atMostMs);
  });

  it("stays within what setTimeout can wait for every timer of the login", () => {
    expect(AUTH_TIMING.sessionMs).toBeLessThan(LONGEST_TIMEOUT_MS);
    expect(AUTH_TIMING.recheckMs).toBeLessThan(LONGEST_TIMEOUT_MS);
  });
});

describe("SessionExpiry", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("looks again after 7 days at most when the clock was set back by a month", () => {
    const dropOver = jest.fn();
    const sessions = { nextEndInMs: () => 37 * DAY_MS, dropOver } as unknown as SessionStore;

    new SessionExpiry(sessions, { now: () => 0 }).schedule();
    jest.advanceTimersByTime(AUTH_TIMING.sessionMs - 1);
    expect(dropOver).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(dropOver).toHaveBeenCalledTimes(1);
  });
});
