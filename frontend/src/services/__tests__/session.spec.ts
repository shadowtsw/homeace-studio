// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/services/api";
import { watchAuth } from "@/services/authWatch";
import {
  BACKGROUND_HEADER,
  checkSession,
  forgetSessionKey,
  hasSessionKey,
  noticeUse,
  readSessionView,
  readStartTarget,
  SESSION_KEY_HEADER,
  sessionHeaders,
  USE_WINDOW_MS,
} from "@/services/session";

const KEY = "k".repeat(43);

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

afterEach(() => {
  forgetSessionKey();
  watchAuth(null);
  vi.unstubAllGlobals();
});

describe("checkSession", () => {
  it("is the app as always when the backend has no login (inside HA: 404)", async () => {
    stubFetch(answer(404, { message: "NOT_FOUND", error: true, data: null }));

    await expect(checkSession()).resolves.toEqual({ kind: "app" });
    expect(hasSessionKey()).toBe(false);
  });

  it("is the app as always when nothing answers", async () => {
    stubFetch(new TypeError("offline"));

    await expect(checkSession()).resolves.toEqual({ kind: "app" });
  });

  it("asks for a login when the container has no session for this browser", async () => {
    stubFetch(answer(401, { message: "AUTH_REQUIRED", error: true, data: null }));

    await expect(checkSession()).resolves.toEqual({ kind: "loggedOut" });
  });

  it("keeps the key half in memory and names the user", async () => {
    stubFetch(
      answer(200, {
        message: "OK",
        error: false,
        data: { userId: "u1", userName: "Tim", key: KEY },
      }),
    );

    await expect(checkSession()).resolves.toEqual({
      kind: "loggedIn",
      userId: "u1",
      userName: "Tim",
    });
    expect(hasSessionKey()).toBe(true);
  });
});

describe("readSessionView", () => {
  it("takes only a key of the backend's form", () => {
    const data = { userId: "u1", userName: "Tim" };

    expect(readSessionView({ data: { ...data, key: KEY } })?.key).toBe(KEY);
    expect(readSessionView({ data: { ...data, key: "short" } })).toBeNull();
    expect(readSessionView({ data: { ...data, key: `${KEY}\r\nx-evil: 1` } })).toBeNull();
    expect(readSessionView({ data: { ...data, key: 42 } })).toBeNull();
    expect(readSessionView({ data: null })).toBeNull();
    expect(readSessionView("nonsense")).toBeNull();
  });

  it("builds a fresh object with only the known fields", () => {
    const view = readSessionView({
      data: { userId: "u1", userName: "Tim", key: KEY, isAdmin: true },
    });

    expect(view).toEqual({ userId: "u1", userName: "Tim", key: KEY });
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
    stubFetch(
      answer(200, { message: "OK", error: false, data: { userId: "u1", userName: "", key: KEY } }),
    );
    await checkSession();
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
    const onAnswer = vi.fn<() => void>();
    watchAuth({ onLoggedOut, onWaiting, onAnswer });
    stubFetch(
      answer(401, { message: "AUTH_REQUIRED", error: true, data: null }),
      answer(503, { message: "AUTH_HA_UNREACHABLE", error: true, data: null }),
      answer(409, { message: "FLOW_CHANGED_IN_HA", error: true, data: null }),
      answer(200, { message: "OK", error: false, data: 1 }),
    );

    for (let i = 0; i < 3; i++) await apiFetch({ path: "/x" }).catch(() => undefined);
    await apiFetch({ path: "/x" });

    expect(onLoggedOut).toHaveBeenCalledTimes(1);
    expect(onWaiting).toHaveBeenCalledTimes(1);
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

describe("background mark (Session 263 G4)", () => {
  afterEach(() => vi.useRealTimers());

  async function logIn(): Promise<void> {
    stubFetch(
      answer(200, {
        message: "OK",
        error: false,
        data: { userId: "u1", userName: "Tim", key: KEY },
      }),
    );
    await checkSession();
  }

  it("marks requests as background after 5 min without a click, key or scroll", async () => {
    vi.useFakeTimers();
    await logIn();
    noticeUse();
    window.dispatchEvent(new Event("pointerdown"));

    vi.advanceTimersByTime(USE_WINDOW_MS - 1);
    expect(sessionHeaders()[BACKGROUND_HEADER]).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(sessionHeaders()).toEqual({ [SESSION_KEY_HEADER]: KEY, [BACKGROUND_HEADER]: "1" });

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(sessionHeaders()[BACKGROUND_HEADER]).toBeUndefined();
  });

  it("sends no mark inside HA (no key)", () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(USE_WINDOW_MS * 2);

    expect(sessionHeaders()).toEqual({});
  });
});
