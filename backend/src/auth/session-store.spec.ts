import { AUTH_LIMITS, AUTH_TIMING } from "./auth.constants";
import { SessionStore } from "./session-store";

const NOW = 1_000_000;
const USER = { userId: "user-1", userName: "Anna", refreshToken: "refresh-1" };

describe("SessionStore", () => {
  it("gives every login a new ID and key", () => {
    const store = new SessionStore(jest.fn());
    const first = store.create({ ...USER, now: NOW });
    const second = store.create({ ...USER, now: NOW });

    expect(first.id).not.toBe(second.id);
    expect(first.key).not.toBe(first.id);
    expect(store.find({ id: first.id, now: NOW })).toBe(first);
  });

  it("lets a session go 7 days after its login, however lately it was used, and tells", () => {
    const onDropped = jest.fn();
    const store = new SessionStore(onDropped);
    const session = store.create({ ...USER, now: NOW });
    const end = NOW + AUTH_TIMING.sessionMs;
    session.lastUsedAt = end - 1;

    expect(store.find({ id: session.id, now: end - 1 })).toBe(session);
    expect(store.find({ id: session.id, now: end })).toBeNull();
    expect(onDropped).toHaveBeenCalledWith(session);
  });

  it("knows when the next session ends, and lets only those go whose time is over", () => {
    const onDropped = jest.fn();
    const store = new SessionStore(onDropped);
    expect(store.nextEndInMs(NOW)).toBeNull();
    const first = store.create({ ...USER, now: NOW });
    const second = store.create({ ...USER, now: NOW + 1_000 });

    expect(store.nextEndInMs(NOW + 1_000)).toBe(AUTH_TIMING.sessionMs - 1_000);
    store.dropOver(NOW + AUTH_TIMING.sessionMs);

    expect(onDropped.mock.calls).toEqual([[first]]);
    expect(store.nextEndInMs(NOW + AUTH_TIMING.sessionMs)).toBe(1_000);
    expect(store.find({ id: second.id, now: NOW + AUTH_TIMING.sessionMs })).toBe(second);
  });

  it("makes room by dropping the session unused longest", () => {
    const onDropped = jest.fn();
    const store = new SessionStore(onDropped);
    const oldest = store.create({ ...USER, now: NOW });
    for (let index = 1; index < AUTH_LIMITS.sessions; index++) {
      store.create({ ...USER, now: NOW + index });
    }

    store.create({ ...USER, now: NOW + AUTH_LIMITS.sessions });

    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(onDropped).toHaveBeenCalledWith(oldest);
    expect(store.find({ id: oldest.id, now: NOW + AUTH_LIMITS.sessions })).toBeNull();
  });

  it("deletes on purpose without telling (the caller ends the login at HA)", () => {
    const onDropped = jest.fn();
    const store = new SessionStore(onDropped);
    const session = store.create({ ...USER, now: NOW });

    expect(store.delete(session.id)).toBe(session);
    expect(store.find({ id: session.id, now: NOW })).toBeNull();
    expect(onDropped).not.toHaveBeenCalled();
  });
});
