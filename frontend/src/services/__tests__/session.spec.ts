// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/services/api";
import { watchAuth } from "@/services/authWatch";
import {
  checkSession,
  readNewSession,
  readSessionUser,
  readStartTarget,
  startSession,
} from "@/services/session";
import {
  currentSessionKey,
  forgetSessionKey,
  readStoredKey,
  SESSION_KEY_HEADER,
  setSessionKey,
  storeKey,
} from "@/services/sessionKey";

const KEY = "k".repeat(43);
const NEW_KEY = "n".repeat(43);
const CODE = "c".repeat(43);

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function stubFetch(
  ...responses: (Response | Error)[]
): ReturnType<typeof vi.fn<typeof globalThis.fetch>> {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetch.mockRejectedValueOnce(response);
    else fetch.mockResolvedValueOnce(response);
  }
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const envelope = (data: unknown, message = "OK") => ({ message, error: message !== "OK", data });
const tim = () => answer(200, envelope({ userId: "u1", userName: "Tim" }));
const newLogin = () => answer(200, envelope({ userId: "u1", userName: "Tim", key: NEW_KEY }));
const refused = (message = "AUTH_REQUIRED") => answer(401, envelope(null, message));

afterEach(() => {
  forgetSessionKey();
  localStorage.clear();
  watchAuth(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("checkSession", () => {
  it("is the app as always when the backend has no login (inside HA: 404)", async () => {
    stubFetch(answer(404, { message: "NOT_FOUND", error: true, data: null }));

    await expect(checkSession(null)).resolves.toEqual({ kind: "app" });
  });

  it("is the app as always when nothing answers", async () => {
    stubFetch(new TypeError("offline"));

    await expect(checkSession(KEY)).resolves.toEqual({ kind: "app" });
  });

  it("asks for a login when the container has no session for this browser", async () => {
    const fetch = stubFetch(refused());

    await expect(checkSession(null)).resolves.toEqual({ kind: "loggedOut", isKeyMissing: false });
    expect(fetch.mock.calls[0]?.[1]?.headers).toEqual({});
  });

  it("knows a living login whose key this browser did not keep", async () => {
    stubFetch(refused("AUTH_KEY_MISSING"));

    await expect(checkSession(null)).resolves.toEqual({ kind: "loggedOut", isKeyMissing: true });
  });

  it("names the key's user with both halves, and does not start to use the key", async () => {
    const fetch = stubFetch(tim());

    await expect(checkSession(KEY)).resolves.toEqual({
      kind: "loggedIn",
      userId: "u1",
      userName: "Tim",
    });
    expect(fetch.mock.calls[0]?.[1]?.headers).toEqual({ [SESSION_KEY_HEADER]: KEY });
    expect(currentSessionKey()).toBeNull();
  });
});

describe("startSession", () => {
  it("exchanges the one-time code for the key, keeps it for reloads and other tabs", async () => {
    const fetch = stubFetch(newLogin());

    await expect(startSession(CODE)).resolves.toEqual({
      check: { kind: "loggedIn", userId: "u1", userName: "Tim" },
      code: "used",
      unstoredKey: null,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe("api/auth/session");
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ code: CODE }),
    });
    expect(currentSessionKey()).toBe(NEW_KEY);
    expect(readStoredKey()).toBe(NEW_KEY);
  });

  it("goes on with the kept key on a reload, a second tab, a restarted browser", async () => {
    storeKey(KEY);
    stubFetch(tim());

    const start = await startSession(null);

    expect(start).toMatchObject({ check: { kind: "loggedIn" }, code: "none" });
    expect(currentSessionKey()).toBe(KEY);
  });

  it("a refused code deletes no kept key: it may belong to another tab's login", async () => {
    storeKey(KEY);
    stubFetch(refused(), tim());

    const start = await startSession(CODE);

    expect(start).toMatchObject({ check: { kind: "loggedIn" }, code: "refused" });
    expect(readStoredKey()).toBe(KEY);
    expect(currentSessionKey()).toBe(KEY);
  });

  it("uses no kept key the backend does not confirm", async () => {
    storeKey(KEY);
    stubFetch(refused());

    expect((await startSession(null)).check.kind).toBe("loggedOut");
    expect(currentSessionKey()).toBeNull();
  });

  it("works for this page with a blocked storage, and hands the key on for the other tabs", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    stubFetch(newLogin());

    const start = await startSession(CODE);

    expect(start).toMatchObject({ code: "used", unstoredKey: NEW_KEY });
    expect(currentSessionKey()).toBe(NEW_KEY);
  });
});

describe("reading the answers", () => {
  it("takes only a key of the backend's form", () => {
    const data = { userId: "u1", userName: "Tim" };

    expect(readNewSession({ data: { ...data, key: KEY } })?.key).toBe(KEY);
    expect(readNewSession({ data: { ...data, key: "short" } })).toBeNull();
    expect(readNewSession({ data: { ...data, key: `${KEY}\r\nx-evil: 1` } })).toBeNull();
    expect(readNewSession({ data: { ...data, key: 42 } })).toBeNull();
    expect(readNewSession({ data })).toBeNull();
    expect(readNewSession({ data: null })).toBeNull();
    expect(readNewSession("nonsense")).toBeNull();
  });

  it("builds a fresh object with only the known fields", () => {
    const data = { userId: "u1", userName: "Tim", key: KEY, isAdmin: true };

    expect(readNewSession({ data })).toEqual({ userId: "u1", userName: "Tim", key: KEY });
    expect(readSessionUser({ data })).toEqual({ userId: "u1", userName: "Tim" });
    expect(readSessionUser({ data: { userName: "Tim" } })).toBeNull();
  });
});

describe("apiFetch with a session", () => {
  it("sends no header of its own inside HA", async () => {
    const fetch = stubFetch(answer(200, { message: "OK", error: false, data: 1 }));

    await apiFetch({ path: "/x", options: { method: "DELETE" } });

    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toBeUndefined();
    expect(init.method).toBe("DELETE");
  });

  it("sends the key half with every request in the container, next to the caller's headers", async () => {
    setSessionKey(KEY);
    const fetch = stubFetch(answer(200, { message: "OK", error: false, data: 1 }));

    await apiFetch({
      path: "/x",
      options: { method: "POST", headers: { "Content-Type": "application/json" } },
    });

    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get(SESSION_KEY_HEADER)).toBe(KEY);
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("tells the auth watch what the session guard said", async () => {
    const onLoggedOut = vi.fn<() => void>();
    const onWaiting = vi.fn<() => void>();
    const onTokenRefused = vi.fn<() => void>();
    const onAnswer = vi.fn<() => void>();
    watchAuth({ onLoggedOut, onWaiting, onTokenRefused, onAnswer });
    stubFetch(
      answer(401, { message: "AUTH_REQUIRED", error: true, data: null }),
      answer(503, { message: "AUTH_HA_UNREACHABLE", error: true, data: null }),
      answer(503, { message: "HA_TOKEN_REFUSED", error: true, data: null }),
      answer(409, { message: "FLOW_CHANGED_IN_HA", error: true, data: null }),
      answer(200, { message: "OK", error: false, data: 1 }),
    );

    for (let i = 0; i < 4; i++) await apiFetch({ path: "/x" }).catch(() => undefined);
    await apiFetch({ path: "/x" });

    expect(onLoggedOut).toHaveBeenCalledTimes(1);
    expect(onWaiting).toHaveBeenCalledTimes(1);
    expect(onTokenRefused).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });
});

describe("readStartTarget (Session 263 G2)", () => {
  it("takes an http(s) address from the answer", () => {
    expect(readStartTarget({ data: { url: "https://ha.example/auth/authorize?x=1" } })).toBe(
      "https://ha.example/auth/authorize?x=1",
    );
    expect(readStartTarget({ data: { url: "http://nas:8099/?login=busy" } })).toBe(
      "http://nas:8099/?login=busy",
    );
  });

  it("takes nothing else", () => {
    expect(readStartTarget({ data: { url: "javascript:alert(1)" } })).toBeNull();
    expect(readStartTarget({ data: { url: "relative/path" } })).toBeNull();
    expect(readStartTarget({ data: { url: 5 } })).toBeNull();
    expect(readStartTarget({ data: null })).toBeNull();
    expect(readStartTarget(null)).toBeNull();
  });
});
