import { AUTH_LIMITS, AUTH_TIMING } from "./auth.constants";
import { LoginStates } from "./login-states";

const NOW = 1_000_000;
const MINUTE_MS = 60_000;

describe("LoginStates", () => {
  it("accepts a state once, with the cookie of its own browser", () => {
    const states = new LoginStates();
    const start = states.create(NOW);
    if (!start) throw new Error("no start");

    expect(states.consume({ ...start, now: NOW + 1 })).toBe(true);
    expect(states.consume({ ...start, now: NOW + 2 })).toBe(false);
  });

  it("refuses another browser's cookie and uses the state up", () => {
    const states = new LoginStates();
    const start = states.create(NOW);
    if (!start) throw new Error("no start");

    expect(states.consume({ state: start.state, browserKey: "other", now: NOW })).toBe(false);
    expect(states.consume({ ...start, now: NOW })).toBe(false);
  });

  it("refuses a state after its time", () => {
    const states = new LoginStates();
    const start = states.create(NOW);
    if (!start) throw new Error("no start");

    expect(states.consume({ ...start, now: NOW + AUTH_TIMING.stateTtlMs })).toBe(false);
  });

  it("refuses an unknown state", () => {
    expect(new LoginStates().consume({ state: "x", browserKey: "y", now: NOW })).toBe(false);
  });

  it("makes long random values, different each time", () => {
    const states = new LoginStates();
    const first = states.create(NOW);
    const second = states.create(NOW);

    expect(first?.state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first?.state).not.toBe(second?.state);
    expect(first?.browserKey).not.toBe(first?.state);
  });

  it("slows down: no more starts per minute than the limit", () => {
    const states = new LoginStates();
    for (let index = 0; index < AUTH_LIMITS.loginStartsPerMinute; index++) {
      expect(states.create(NOW)).not.toBeNull();
    }

    expect(states.create(NOW)).toBeNull();
    expect(states.create(NOW + MINUTE_MS)).not.toBeNull();
  });

  it("keeps at most the limit of open starts", () => {
    const states = new LoginStates();
    let now = NOW;
    for (let index = 0; index < AUTH_LIMITS.pendingStates; index++) {
      // One start every 4 s stays below the per-minute limit and inside the state's lifetime
      now += 4_000;
      expect(states.create(now)).not.toBeNull();
    }

    expect(states.create(now + MINUTE_MS)).toBeNull();
    expect(states.create(now + AUTH_TIMING.stateTtlMs + MINUTE_MS)).not.toBeNull();
  });
});
