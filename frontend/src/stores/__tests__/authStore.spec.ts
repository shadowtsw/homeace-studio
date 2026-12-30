// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES } from "@/constants/preferences";
import { apiFetch } from "@/services/api";
import { provideUnsavedCheck, stopListeningToTabs, tellLoggedIn } from "@/services/authTabs";
import { reportAnswer, watchAuth } from "@/services/authWatch";
import { provideSceneTrial } from "@/services/sceneTrial";
import { restoreScene } from "@/services/scenesService";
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
  reloadPage: vi.fn<() => void>(),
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
/** The key belongs to somebody else. */
const annaLoggedIn = () => answer(200, "OK", { userId: "u2", userName: "Anna" });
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
  // Sent last, so once it is heard everything before it was too
  const last = "l".repeat(43);
  tellLoggedIn(last);
  await vi.waitFor(() => expect(heard.at(-1)).toEqual({ type: "loggedIn", key: last }));
  otherTab.close();
  return heard.slice(0, -1);
}

function sayFromOtherTab(message: unknown): void {
  const otherTab = new BroadcastChannel("homeace.auth");
  otherTab.postMessage(message);
  otherTab.close();
}

/** The scene editor shows "scene.abend" on the devices. */
function haveSceneTrial(): () => void {
  return provideSceneTrial({
    isRunning: () => true,
    putBack: (key) => restoreScene({ entityId: "scene.abend", trialId: "trial-abend", key }),
    leavePage: () => undefined,
  });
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
  document.documentElement.style.visibility = "";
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

    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });

    expect(auth.sessionState).toBe("loggedOut");
    expect(auth.mode).toBe("session");
  });

  it("waits for HA while it cannot confirm the login, and comes back by itself", async () => {
    const auth = await working();

    reportAnswer({ ok: false, messageId: "AUTH_HA_UNREACHABLE", sentKey: KEY });
    expect(auth.sessionState).toBe("waiting");

    reportAnswer({ ok: true, messageId: null, sentKey: KEY });
    expect(auth.sessionState).toBe("ok");
  });

  it("keeps saying that HA refused HA_TOKEN, also while requests without HA get through", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_HA_UNREACHABLE", sentKey: KEY });

    reportAnswer({ ok: false, messageId: "HA_TOKEN_REFUSED", sentKey: KEY });
    expect(auth.sessionState).toBe("tokenRefused");

    reportAnswer({ ok: true, messageId: null, sentKey: KEY });
    reportAnswer({ ok: false, messageId: "AUTH_HA_UNREACHABLE", sentKey: KEY });
    expect(auth.sessionState).toBe("tokenRefused");

    // HomeAce was restarted: its logins are gone
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });
    expect(auth.sessionState).toBe("loggedOut");
    reportAnswer({ ok: false, messageId: "HA_TOKEN_REFUSED", sentKey: KEY });
    expect(auth.sessionState).toBe("loggedOut");
  });

  it("does not turn 'Abgemeldet' into 'Wartet' or back to fine without a new login", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });

    reportAnswer({ ok: false, messageId: "AUTH_HA_UNREACHABLE", sentKey: KEY });
    reportAnswer({ ok: true, messageId: null, sentKey: KEY });

    expect(auth.sessionState).toBe("loggedOut");
  });

  it("goes on with the new key once the login window logged in", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });
    storeKey(NEW_KEY);
    const fetch = stubFetch(loggedIn());

    sayFromOtherTab({ type: "loggedIn", key: null });

    await vi.waitFor(() => expect(auth.sessionState).toBe("ok"));
    expect(currentSessionKey()).toBe(NEW_KEY);
    expect(fetch.mock.calls[0]?.[1]?.headers).toEqual({ "x-homeace-session": NEW_KEY });
  });

  it("takes the key from the message when the browser's storage took none", async () => {
    const auth = await working();
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });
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

describe("authStore when another tab logs in", () => {
  let takeBack: (() => void) | null = null;

  afterEach(() => {
    takeBack?.();
    takeBack = null;
  });

  function haveUnsavedWork(): void {
    takeBack = provideUnsavedCheck(() => true);
  }

  /** Another tab logged in: its key is in the storage, `answers` say whose it is. */
  function newKeyFromOtherTab(...answers: Response[]) {
    storeKey(NEW_KEY);
    const fetch = stubFetch(...answers);
    sayFromOtherTab({ type: "loggedIn", key: null });
    return fetch;
  }

  it("takes the same user's new key without a word, also when it noticed no end", async () => {
    haveUnsavedWork();
    const auth = await working();

    newKeyFromOtherTab(loggedIn());

    await vi.waitFor(() => expect(currentSessionKey()).toBe(NEW_KEY));
    expect(auth.sessionState).toBe("ok");
    expect(auth.renewals).toBe(1);
    expect(pageAddress.replacePage).not.toHaveBeenCalled();
  });

  it("shows a fresh page for another user when nothing is unsaved", async () => {
    const auth = await working();

    newKeyFromOtherTab(annaLoggedIn());

    await vi.waitFor(() =>
      expect(pageAddress.replacePage).toHaveBeenCalledWith("http://localhost:3000/?login=switched"),
    );
    expect(auth.isLeaving).toBe(true);
    expect(currentSessionKey()).toBeNull();
  });

  it("stays with unsaved work, and never works with the other user's key", async () => {
    haveUnsavedWork();
    const auth = await working();

    newKeyFromOtherTab(annaLoggedIn());

    await vi.waitFor(() => expect(auth.sessionState).toBe("otherUser"));
    expect(auth.otherUserName).toBe("Anna");
    expect(auth.userName).toBe("Tim");
    expect(currentSessionKey()).toBe(KEY);
    expect(pageAddress.replacePage).not.toHaveBeenCalled();

    // The refusals of the first user's old key change nothing
    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });
    expect(auth.sessionState).toBe("otherUser");
  });

  it("says that the work here is the first user's when another tab asks before logging out", async () => {
    haveUnsavedWork();
    const auth = await working();
    newKeyFromOtherTab(annaLoggedIn());
    await vi.waitFor(() => expect(auth.sessionState).toBe("otherUser"));

    const otherTab = new BroadcastChannel("homeace.auth");
    const heard: unknown[] = [];
    otherTab.onmessage = (event: MessageEvent<unknown>) => heard.push(event.data);
    otherTab.postMessage({ type: "askUnsaved", id: "q" });
    await vi.waitFor(() => expect(heard).toHaveLength(1));
    otherTab.close();

    expect(heard).toEqual([
      { type: "hasUnsaved", id: "q", user: { userId: "u1", userName: "Tim" } },
    ]);
  });

  it.each([
    { hasWork: false, outcome: "shows the fresh page" },
    { hasWork: true, outcome: "stays with the unsaved work" },
  ])(
    "puts a scene trial back with the new login, nothing else, and $outcome",
    async ({ hasWork }) => {
      if (hasWork) haveUnsavedWork();
      const auth = await working();
      const endTrial = haveSceneTrial();

      const fetch = newKeyFromOtherTab(annaLoggedIn(), answer(200, "OK"));
      await vi.waitFor(() =>
        expect(auth.isLeaving || auth.sessionState === "otherUser").toBe(true),
      );
      endTrial();

      expect(fetch.mock.calls.map(([url]) => url)).toEqual([
        "api/auth/session",
        "api/scenes/scene.abend/restore",
      ]);
      const sent = new Headers(fetch.mock.calls[1]?.[1]?.headers);
      expect(sent.get("x-homeace-session")).toBe(NEW_KEY);
      expect(currentSessionKey()).toBe(hasWork ? KEY : null);
    },
  );

  it("keeps a scene trial running when the same user logs in anew", async () => {
    const auth = await working();
    const endTrial = haveSceneTrial();

    const fetch = newKeyFromOtherTab(loggedIn());
    await vi.waitFor(() => expect(auth.renewals).toBe(1));
    endTrial();

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("goes on when the first user logs in again", async () => {
    haveUnsavedWork();
    const auth = await working();
    newKeyFromOtherTab(annaLoggedIn());
    await vi.waitFor(() => expect(auth.sessionState).toBe("otherUser"));
    const thirdKey = "t".repeat(43);

    storeKey(thirdKey);
    stubFetch(loggedIn());
    sayFromOtherTab({ type: "loggedIn", key: null });

    await vi.waitFor(() => expect(auth.sessionState).toBe("ok"));
    expect(currentSessionKey()).toBe(thirdKey);
  });

  it("goes on as the other user once the work is given up", async () => {
    haveUnsavedWork();
    const auth = await working();
    newKeyFromOtherTab(annaLoggedIn());
    await vi.waitFor(() => expect(auth.sessionState).toBe("otherUser"));

    auth.goOnAsOtherUser();

    expect(auth.isLeaving).toBe(true);
    expect(pageAddress.replacePage).toHaveBeenCalledWith("http://localhost:3000/?login=switched");
  });

  it("finds the new login in the storage when it slept through the message", async () => {
    const auth = await working();
    storeKey(NEW_KEY);
    stubFetch(loggedIn());

    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });

    await vi.waitFor(() => expect(auth.sessionState).toBe("ok"));
    expect(currentSessionKey()).toBe(NEW_KEY);
  });

  /** The browser's own word that another tab changed the storage. */
  const storageChanged = (newValue: string | null): boolean =>
    window.dispatchEvent(
      new StorageEvent("storage", { key: PREFERENCES.sessionKey.storageKey, newValue }),
    );

  it("takes the new key from the storage event alone: the message may come before it (Session 269 F6)", async () => {
    const auth = await working();
    const fetch = stubFetch(loggedIn());

    storeKey(NEW_KEY);
    storageChanged(NEW_KEY);

    await vi.waitFor(() => expect(auth.renewals).toBe(1));
    expect(currentSessionKey()).toBe(NEW_KEY);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks once when message and storage event both come, and ignores a removed key", async () => {
    const auth = await working();
    storageChanged(null);
    storeKey(NEW_KEY);
    const fetch = stubFetch(loggedIn());

    sayFromOtherTab({ type: "loggedIn", key: null });
    storageChanged(NEW_KEY);
    await vi.waitFor(() => expect(auth.renewals).toBe(1));
    storageChanged(NEW_KEY);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(auth.renewals).toBe(1);
  });

  it("ignores a late refusal of the key it no longer uses", async () => {
    const auth = await working();
    newKeyFromOtherTab(loggedIn());
    await vi.waitFor(() => expect(currentSessionKey()).toBe(NEW_KEY));

    reportAnswer({ ok: false, messageId: "AUTH_REQUIRED", sentKey: KEY });

    expect(auth.sessionState).toBe("ok");
  });

  it("follows the newest login when two come in one after the other", async () => {
    haveUnsavedWork();
    const auth = await working();
    let answerFirst: (response: Response) => void = () => undefined;
    const first = new Promise<Response>((resolve) => (answerFirst = resolve));
    storeKey(NEW_KEY);
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValueOnce(first);
    vi.stubGlobal("fetch", fetch);
    sayFromOtherTab({ type: "loggedIn", key: null });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    const thirdKey = "t".repeat(43);
    storeKey(thirdKey);
    fetch.mockResolvedValueOnce(loggedIn());
    sayFromOtherTab({ type: "loggedIn", key: null });
    await vi.waitFor(() => expect(currentSessionKey()).toBe(thirdKey));
    answerFirst(annaLoggedIn());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(auth.sessionState).toBe("ok");
    expect(currentSessionKey()).toBe(thirdKey);
  });

  it("starts the login page anew with the kept key", async () => {
    stubFetch(answer(401, "AUTH_REQUIRED"));
    await useAuthStore().init();

    newKeyFromOtherTab();

    await vi.waitFor(() => expect(pageAddress.reloadPage).toHaveBeenCalledTimes(1));
  });

  it("leaves the login page as it is when the storage took no key", async () => {
    stubFetch(answer(401, "AUTH_REQUIRED"));
    await useAuthStore().init();

    sayFromOtherTab({ type: "loggedIn", key: NEW_KEY });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(pageAddress.reloadPage).not.toHaveBeenCalled();
  });

  it("knows on the fresh page that the user has changed, once", async () => {
    window.history.replaceState(null, "", "/?login=switched");
    const auth = await working();

    expect(auth.hasSwitchedUser).toBe(true);
    expect(window.location.search).toBe("");
    expect(auth.reason).toBeNull();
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

    expect(await heardByOtherTabs(() => auth.logout())).toEqual([
      { type: "loggedOut", areScenesBack: true },
    ]);
  });

  it("says in every tab when HA did not put the devices of a scene trial back", async () => {
    const auth = await working();
    stubFetch(answer(200, "OK", { areScenesBack: false }));

    expect(await heardByOtherTabs(() => auth.logout())).toEqual([
      { type: "loggedOut", areScenesBack: false },
    ]);

    expect(pageAddress.replacePage).toHaveBeenCalledExactlyOnceWith(
      "http://localhost:3000/?login=logged-out-scene",
    );
  });

  it("says the same when the logout was clicked in another tab", async () => {
    await working();

    sayFromOtherTab({ type: "loggedOut", areScenesBack: false });

    await vi.waitFor(() =>
      expect(pageAddress.replacePage).toHaveBeenCalledExactlyOnceWith(
        "http://localhost:3000/?login=logged-out-scene",
      ),
    );
  });

  it("sends nothing but the logout: the backend puts a scene trial back itself", async () => {
    const auth = await working();
    const endTrial = haveSceneTrial();
    const fetch = stubFetch(answer(200, "OK"));

    await auth.logout();
    endTrial();

    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["api/auth/logout"]);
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

describe("authStore.logout when the page closes before it is through (Session 271 G1)", () => {
  const isHidden = (): boolean => document.documentElement.style.visibility === "hidden";
  const closePage = (): boolean => window.dispatchEvent(new Event("pagehide"));
  /** The browser kept the closed page in its memory and shows it again ("back"). */
  const comeBack = (): boolean =>
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  // A closed page waits for that; the tests share one window
  afterEach(() => void comeBack());
  const neverAnswers = (): ReturnType<typeof stubFetch> => {
    const fetch = stubFetch();
    fetch.mockReturnValue(new Promise(() => undefined));
    return fetch;
  };

  it("logs out with a last request, forgets the key and tells the other tabs", async () => {
    const auth = await working();
    const fetch = neverAnswers();

    const heard = await heardByOtherTabs(() => {
      void auth.logout();
      return Promise.resolve(closePage());
    });

    expect(fetch).toHaveBeenLastCalledWith("api/auth/logout", {
      method: "POST",
      keepalive: true,
      headers: { "x-homeace-session": KEY },
    });
    expect([currentSessionKey(), readStoredKey()]).toEqual([null, null]);
    expect(localStorage.getItem(WAS_LOGGED_IN)).toBeNull();
    expect(heard).toContainEqual({ type: "loggedOut", areScenesBack: true });
    // Closing asks nothing about unsaved work any more
    expect(auth.isLeaving).toBe(true);
  });

  it("shows nothing any more when the browser brings the page back, only the login page", async () => {
    const auth = await working();
    neverAnswers();
    void auth.logout();

    closePage();
    expect(isHidden()).toBe(true);
    expect(pageAddress.replacePage).not.toHaveBeenCalled();

    comeBack();
    expect(pageAddress.replacePage).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("?login=logged-out"),
    );
  });

  it("a logout that did not work leaves the page as it is, closing it later too", async () => {
    const auth = await working();
    const fetch = stubFetch(answer(503, "HA_UNREACHABLE"));
    await expect(auth.logout()).rejects.toThrow("HA_UNREACHABLE");

    closePage();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(isHidden()).toBe(false);
    expect([currentSessionKey(), readStoredKey()]).toEqual([KEY, KEY]);
    expect(auth.isLeaving).toBe(false);
  });

  it("the late end of the logout does nothing more: another login may live by then", async () => {
    const auth = await working();
    const fetch = stubFetch();
    let refuse!: (reason: Error) => void;
    fetch.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    const done = auth.logout();
    expect(fetch).toHaveBeenCalledTimes(1);

    closePage();
    storeKey(NEW_KEY);
    refuse(new TypeError("cancelled"));
    await done;

    expect(readStoredKey()).toBe(NEW_KEY);
    expect(pageAddress.replacePage).not.toHaveBeenCalled();
  });

  it("before the logout has begun, closing logs out only when that is decided", async () => {
    const auth = await working();
    const fetch = neverAnswers();
    let isDecided = false;
    const stop = auth.logoutWhenClosed(() => isDecided);

    closePage();
    expect(fetch).not.toHaveBeenCalled();
    expect(readStoredKey()).toBe(KEY);

    isDecided = true;
    stop();
    closePage();
    expect(fetch).not.toHaveBeenCalled();

    auth.logoutWhenClosed(() => isDecided);
    closePage();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(readStoredKey()).toBeNull();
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
