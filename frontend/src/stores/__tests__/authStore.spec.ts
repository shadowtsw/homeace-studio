// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES } from "@/constants/preferences";
import { apiFetch } from "@/services/api";
import { stopListeningToTabs } from "@/services/authTabs";
import { reportAnswer, watchAuth } from "@/services/authWatch";
import { LOGIN_URL } from "@/services/session";
import {
  currentSessionKey,
  forgetSessionKey,
  readStoredKey,
  storeKey,
} from "@/services/sessionKey";
import * as pageAddress from "@/utils/auth/pageAddress";

import { useAuthStore } from "../authStore";

vi.mock("@/utils/auth/pageAddress", async (original) => ({
  ...(await original<typeof import("@/utils/auth/pageAddress")>()),
  goTo: vi.fn<(url: string) => void>(),
  replacePage: vi.fn<(url: string) => void>(),
  openWindow: vi.fn<(options: { url: string; name: string }) => Window | null>(),
  closeThisWindow: vi.fn<() => void>(),
}));

const KEY = "k".repeat(43);
const NEW_KEY = "n".repeat(43);
const CODE = "c".repeat(43);
const HA_PAGE = "http://ha.example:8123/auth/authorize?state=s";
const WAS_LOGGED_IN = PREFERENCES.wasLoggedIn.storageKey;

function answer(status: number, message: string, data: unknown = null): Response {
  return new Response(JSON.stringify({ message, error: status >= 400, data }), { status });
}

/** The kept key is still good: a reload, a second tab. */
const loggedIn = () => answer(200, "OK", { userId: "u1", userName: "Tim" });
/** The answer to the one-time code of a login just done. */
const newLogin = () => answer(200, "OK", { userId: "u1", userName: "Tim", key: NEW_KEY });

/** The page as it works in the container, with the key this browser kept. */
async function working(): Promise<ReturnType<typeof useAuthStore>> {
  storeKey(KEY);
  stubFetch(loggedIn());
  const auth = useAuthStore();
  await auth.init();
  return auth;
}

/** What the other tabs hear while `run` goes on. */
async function heardByOtherTabs(run: () => Promise<unknown>): Promise<unknown[]> {
  const otherTab = new BroadcastChannel("homeace.auth");
  const heard: unknown[] = [];
  otherTab.onmessage = (event: MessageEvent<unknown>) => heard.push(event.data);
  await run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  otherTab.close();
  return heard;
}

function sayFromOtherTab(message: unknown): void {
  const otherTab = new BroadcastChannel("homeace.auth");
  otherTab.postMessage(message);
  otherTab.close();
}

function stubFetch(...responses: Response[]): ReturnType<typeof vi.fn<typeof globalThis.fetch>> {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(() => {
  setActivePinia(createPinia());
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.mocked(pageAddress.openWindow).mockReset();
});

afterEach(() => {
  stopListeningToTabs();
  forgetSessionKey();
  watchAuth(null);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("authStore.init", () => {
  it("stays the app as always where the backend has no login (inside HA)", async () => {
    stubFetch(answer(404, "NOT_FOUND"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.mode).toBe("app");
    expect(auth.isContainer).toBe(false);
    expect(auth.canUseApi).toBe(true);
  });

  it("shows the login page without a line on the first visit", async () => {
    stubFetch(answer(401, "AUTH_REQUIRED"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.mode).toBe("login");
    expect(auth.canUseApi).toBe(false);
    expect(auth.reason).toBeNull();
  });

  it("says 'abgelaufen' when this browser was logged in before", async () => {
    localStorage.setItem(WAS_LOGGED_IN, "true");
    stubFetch(answer(401, "AUTH_REQUIRED"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.reason).toBe("expired");
  });

  it("takes the reason from HA's way back and removes it from the address", async () => {
    window.history.replaceState(null, "", "/?login=not-admin#/");
    stubFetch(answer(401, "AUTH_REQUIRED"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.reason).toBe("notAdmin");
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#/");
  });

  it("works with a session and remembers that this browser was logged in", async () => {
    const auth = await working();

    expect(auth.mode).toBe("session");
    expect(auth.sessionState).toBe("ok");
    expect(auth.userName).toBe("Tim");
    expect(localStorage.getItem(WAS_LOGGED_IN)).toBe("true");
    expect(pageAddress.closeThisWindow).not.toHaveBeenCalled();
  });

  it("exchanges the code from HA's way back, keeps the key and tells the other tabs", async () => {
    window.history.replaceState(null, "", `/#login-code=${CODE}`);
    stubFetch(newLogin());
    const auth = useAuthStore();

    const heard = await heardByOtherTabs(() => auth.init());

    expect(auth.mode).toBe("session");
    expect(window.location.href).toBe("http://localhost:3000/");
    expect(readStoredKey()).toBe(NEW_KEY);
    // The key stays in the storage: the channel carries it only when that took none
    expect(heard).toEqual([{ type: "loggedIn", key: null }]);
  });

  it("tells the other tabs nothing on a plain reload", async () => {
    expect(await heardByOtherTabs(working)).toEqual([]);
  });

  it("says the login took too long when the code is refused and no key is kept", async () => {
    window.history.replaceState(null, "", `/#login-code=${CODE}`);
    stubFetch(answer(401, "AUTH_REQUIRED"), answer(401, "AUTH_REQUIRED"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.mode).toBe("login");
    expect(auth.reason).toBe("stale");
  });

  it("names the address when the code is refused because of it (403)", async () => {
    window.history.replaceState(null, "", `/#login-code=${CODE}`);
    stubFetch(new Response("text", { status: 403 }), answer(401, "AUTH_REQUIRED"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.reason).toBe("refused");
  });

  it("says that the browser did not keep the login when only its cookie is left", async () => {
    localStorage.setItem(WAS_LOGGED_IN, "true");
    stubFetch(answer(401, "AUTH_KEY_MISSING"));
    const auth = useAuthStore();

    await auth.init();

    expect(auth.reason).toBe("notKept");
  });
});

describe("authStore while working in the container", () => {
  it("is logged out when the session guard refuses, and stays on the page", async () => {
    const auth = await working();

    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED" });

    expect(auth.sessionState).toBe("loggedOut");
    expect(auth.mode).toBe("session");
  });

  it("waits for HA while it cannot confirm the login, and comes back by itself", async () => {
    const auth = await working();

    reportAnswer({ ok: false, messageId: "AUTH_HA_UNREACHABLE" });
    expect(auth.sessionState).toBe("waiting");

    reportAnswer({ ok: true, messageId: null });
    expect(auth.sessionState).toBe("ok");
  });

  it("does not turn 'Abgemeldet' into 'Wartet' or back to fine without a new login", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED" });

    reportAnswer({ ok: false, messageId: "AUTH_HA_UNREACHABLE" });
    reportAnswer({ ok: true, messageId: null });

    expect(auth.sessionState).toBe("loggedOut");
  });

  it("goes on with the new key once the login window logged in", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED" });
    storeKey(NEW_KEY);
    const fetch = stubFetch(loggedIn());

    sayFromOtherTab({ type: "loggedIn", key: null });

    await vi.waitFor(() => expect(auth.sessionState).toBe("ok"));
    expect(currentSessionKey()).toBe(NEW_KEY);
    expect(fetch.mock.calls[0]?.[1]?.headers).toEqual({ "x-homeace-session": NEW_KEY });
  });

  it("takes the key from the message when the browser's storage took none", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED" });
    stubFetch(loggedIn());

    sayFromOtherTab({ type: "loggedIn", key: NEW_KEY });

    await vi.waitFor(() => expect(currentSessionKey()).toBe(NEW_KEY));
    expect(auth.sessionState).toBe("ok");
  });

  it("opens a window during the click for 'Neu anmelden', then sends it to HA's page", async () => {
    const auth = await working();
    const assign = vi.fn<(url: string) => void>();
    vi.mocked(pageAddress.openWindow).mockReturnValue({
      location: { assign },
    } as unknown as Window);
    const fetch = stubFetch(answer(200, "OK", { url: HA_PAGE }));

    auth.relogin();

    expect(pageAddress.openWindow).toHaveBeenCalledWith({
      url: "about:blank",
      name: "homeace-login",
    });
    expect(auth.isWindowBlocked).toBe(false);
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(HA_PAGE));
    expect(fetch).toHaveBeenCalledWith(LOGIN_URL, expect.objectContaining({ method: "POST" }));
  });

  it("sends that window to HomeAce's own login page with the reason when the start is refused", async () => {
    const auth = await working();
    const assign = vi.fn<(url: string) => void>();
    vi.mocked(pageAddress.openWindow).mockReturnValue({
      location: { assign },
    } as unknown as Window);
    stubFetch(new Response("text", { status: 403 }));

    auth.relogin();

    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledWith("http://localhost:3000/?login=refused"),
    );
  });

  it("the login window names its reason even while another login lives, and stays open", async () => {
    vi.stubGlobal("opener", { homeaceLoginWindow: window });
    window.history.replaceState(null, "", "/?login=not-admin");
    const fetch = stubFetch();
    const auth = useAuthStore();

    await auth.init();

    expect(auth.mode).toBe("login");
    expect(auth.reason).toBe("notAdmin");
    expect(auth.isLoginWindow).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    expect(pageAddress.closeThisWindow).not.toHaveBeenCalled();
  });

  it("says so when the browser blocked that window, and starts no login", async () => {
    const auth = await working();
    vi.mocked(pageAddress.openWindow).mockReturnValue(null);
    const fetch = stubFetch();

    auth.relogin();

    expect(auth.isWindowBlocked).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("authStore.login (Session 263 G2)", () => {
  it("starts with a POST and goes where the answer says (HA's page)", async () => {
    const fetch = stubFetch(answer(200, "OK", { url: HA_PAGE }));
    const auth = useAuthStore();
    auth.reason = "expired";

    await auth.login();

    expect(fetch).toHaveBeenCalledWith(LOGIN_URL, expect.objectContaining({ method: "POST" }));
    expect(pageAddress.goTo).toHaveBeenCalledWith(HA_PAGE);
    expect(auth.reason).toBeNull();
  });

  it("goes home with 'busy' when the answer says so", async () => {
    stubFetch(answer(200, "OK", { url: "http://nas:8099/?login=busy" }));

    await useAuthStore().login();

    expect(pageAddress.goTo).toHaveBeenCalledWith("http://nas:8099/?login=busy");
  });

  it("stays and names the reason when the backend refuses the start (403)", async () => {
    stubFetch(new Response("text", { status: 403 }));
    const auth = useAuthStore();

    expect(await auth.login()).toBe(false);

    expect(auth.reason).toBe("refused");
    expect(pageAddress.goTo).not.toHaveBeenCalled();
  });

  it("falls back to the plain start address without a usable answer (as a link would)", async () => {
    stubFetch(answer(502, "x"));
    await useAuthStore().login();
    stubFetch(answer(200, "OK", { url: "javascript:alert(1)" }));
    await useAuthStore().login();

    expect(pageAddress.goTo).toHaveBeenNthCalledWith(1, LOGIN_URL);
    expect(pageAddress.goTo).toHaveBeenNthCalledWith(2, LOGIN_URL);
  });
});

describe("authStore.logout", () => {
  it("ends the session with both halves, forgets the key and shows a fresh login page", async () => {
    const auth = await working();
    const fetch = stubFetch(answer(200, "OK"));

    await auth.logout();

    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("api/auth/logout");
    expect(new Headers(init.headers).get("x-homeace-session")).toBe(KEY);
    expect(currentSessionKey()).toBeNull();
    expect(readStoredKey()).toBeNull();
    expect(auth.isLeaving).toBe(true);
    expect(localStorage.getItem(WAS_LOGGED_IN)).toBeNull();
    expect(pageAddress.replacePage).toHaveBeenCalledWith("http://localhost:3000/?login=logged-out");
  });

  it("ends the login this browser has now, not an older one of this tab", async () => {
    const auth = await working();
    storeKey(NEW_KEY);
    const fetch = stubFetch(answer(200, "OK"));

    await auth.logout();

    const init = fetch.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("x-homeace-session")).toBe(NEW_KEY);
    expect(readStoredKey()).toBeNull();
  });

  it("tells the other tabs, once the login has ended", async () => {
    const auth = await working();
    stubFetch(answer(200, "OK"));

    expect(await heardByOtherTabs(() => auth.logout())).toEqual([{ type: "loggedOut" }]);
  });

  it("another tab logged out: this one forgets the key and shows a fresh login page too", async () => {
    const auth = await working();

    sayFromOtherTab({ type: "loggedOut" });

    await vi.waitFor(() =>
      expect(pageAddress.replacePage).toHaveBeenCalledWith(
        "http://localhost:3000/?login=logged-out",
      ),
    );
    expect(auth.isLeaving).toBe(true);
    expect(currentSessionKey()).toBeNull();
  });

  it("counts a session that is gone already as logged out", async () => {
    const auth = await working();
    stubFetch(answer(401, "AUTH_REQUIRED"));

    await auth.logout();

    expect(pageAddress.replacePage).toHaveBeenCalled();
  });

  it("keeps the page when logging out failed otherwise", async () => {
    const auth = await working();
    stubFetch(answer(503, "AUTH_HA_UNREACHABLE"));

    await expect(auth.logout()).rejects.toThrow("AUTH_HA_UNREACHABLE");

    expect(pageAddress.replacePage).not.toHaveBeenCalled();
    expect(auth.isLeaving).toBe(false);
    expect(currentSessionKey()).toBe(KEY);
    expect(readStoredKey()).toBe(KEY);
  });
});

describe("authStore when the start had no answer", () => {
  it("shows the login page once the session guard answers", async () => {
    stubFetch(answer(500, "INTERNAL_ERROR"));
    const auth = useAuthStore();
    await auth.init();
    expect(auth.mode).toBe("app");
    stubFetch(answer(401, "AUTH_REQUIRED"));

    await apiFetch({ path: "/entries" }).catch(() => undefined);

    expect(auth.mode).toBe("login");
  });
});
