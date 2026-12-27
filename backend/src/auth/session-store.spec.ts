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

  it("lets an idle session go and tells about it", () => {
    const onDropped = jest.fn();
    const store = new SessionStore(onDropped);
    const session = store.create({ ...USER, now: NOW });

    expect(store.find({ id: session.id, now: NOW + AUTH_TIMING.sessionIdleMs })).toBeNull();
    expect(onDropped).toHaveBeenCalledWith(session);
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
