import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { apiFetch, ApiError } from "@/services/api";
import { hasUnsavedWorkHere, listenToTabs, tellLoggedIn, tellLoggedOut } from "@/services/authTabs";
import { watchAuth } from "@/services/authWatch";
import {
  checkSession,
  LOGOUT_PATH,
  startLogin,
  startSession,
  type SessionStart,
} from "@/services/session";
import {
  currentSessionKey,
  forgetSessionKey,
  readStoredKey,
  removeStoredKey,
  SESSION_KEY_HEADER,
  setSessionKey,
} from "@/services/sessionKey";
import { takeLoginCode } from "@/utils/auth/loginCode";
import {
  LOGGED_OUT_CODE,
  readLoginReason,
  REFUSED_CODE,
  SWITCHED_CODE,
  type LoginReason,
} from "@/utils/auth/loginReason";
import { isOpenedForLogin, openLoginWindow } from "@/utils/auth/loginWindow";
import {
  addressWithCode,
  closeThisWindow,
  goTo,
  reloadPage,
  replacePage,
  takeCodeFromAddress,
} from "@/utils/auth/pageAddress";
import { rememberLogin, wasLoggedIn } from "@/utils/auth/rememberedLogin";

/**
 * Where the page stands: the app as always (inside HA, demo, local), the login page of the
 * container, or working in the container with a session.
 */
export type AuthMode = "app" | "login" | "session";

/**
 * While working in the container: all fine, the login ended, HA cannot confirm it right now, or
 * another user is logged in than the one whose unsaved work this tab holds. That tab then asks the
 * backend nothing in the new user's name.
 */
export type SessionState = "ok" | "loggedOut" | "waiting" | "otherUser";

/**
 * The login with Home Assistant when HomeAce runs in its own container (docs/features/docker-login.md).
 * Inside HA nothing of this shows: the mode stays "app".
 */
export const useAuthStore = defineStore("auth", () => {
  const mode = ref<AuthMode>("app");
  const sessionState = ref<SessionState>("ok");
  /** Whose page this is; it never goes on as another user (owner 27.12.2026). */
  const userId = ref("");
  const userName = ref("");
  /** Who is logged in now, in the state "otherUser". */
  const otherUserName = ref("");
  /** This fresh page replaced one of another user: say once who it is now. */
  const hasSwitchedUser = ref(false);
  /** Counts the new logins this tab went on with, so the list reads again what it missed. */
  const renewals = ref(0);
  /** The line above the login button; gone on the next click. */
  const reason = ref<LoginReason | null>(null);
  /** This window was opened by "Neu anmelden" and closes after the login. */
  const isLoginWindow = ref(false);
  /** Set while logging out on purpose: the page reloads without asking about unsaved work. */
  const isLeaving = ref(false);
  /** "Neu anmelden" could not open its window (pop-up blocker). */
  const isWindowBlocked = ref(false);

  const isContainer = computed(() => mode.value !== "app");
  /** Requests may go out: everywhere but on the login page. */
  const canUseApi = computed(() => mode.value !== "login");

  /** The key of another login this tab is asking about right now. */
  let askedKey: string | null = null;

  /** Before the app shows anything (main.ts): which page, and the reason from HA's way back. */
  async function init(): Promise<void> {
    const code = takeLoginCode();
    const codeOnUrl = takeCodeFromAddress();
    const fromUrl = readLoginReason(codeOnUrl);
    isLoginWindow.value = isOpenedForLogin();
    // The login in this window did not work: it says why even if another login lives in this
    // browser, else it would close without a word
    if (isLoginWindow.value && fromUrl) {
      showLoginPage(fromUrl);
      listenToOtherTabs();
      return;
    }
    const start = await startSession(code);
    apply({ start, fromUrl });

    watchAuth({ onLoggedOut, onWaiting, onAnswer });
    listenToOtherTabs();

    if (start.check.kind !== "loggedIn") return;
    hasSwitchedUser.value = codeOnUrl === SWITCHED_CODE;
    // The key is stored by now: the other tabs read it there as soon as they hear this
    if (start.code === "used") tellLoggedIn(start.unstoredKey);
    if (isLoginWindow.value) closeThisWindow();
  }

  function apply({ start, fromUrl }: { start: SessionStart; fromUrl: LoginReason | null }): void {
    const { check } = start;
    if (check.kind === "app") {
      mode.value = "app";
      return;
    }
    if (check.kind === "loggedOut") {
      showLoginPage(fromUrl ?? reasonWithoutSession(start));
      return;
    }

    mode.value = "session";
    sessionState.value = "ok";
    userId.value = check.userId;
    userName.value = check.userName;
    rememberLogin(true);
  }

  /** Why nobody is logged in, when the address does not say. */
  function reasonWithoutSession({ check, code }: SessionStart): LoginReason | null {
    if (code === "wrongAddress") return "refused";
    if (code === "refused") return "stale";
    if (check.kind === "loggedOut" && check.isKeyMissing) return "notKept";

    return wasLoggedIn() ? "expired" : null;
  }

  function showLoginPage(next: LoginReason | null): void {
    mode.value = "login";
    reason.value = next;
  }

  /** The session guard refused a request: the login is gone. */
  function onLoggedOut(): void {
    // The app started without a session check answer; this answer proves the container
    if (mode.value === "app") {
      showLoginPage(wasLoggedIn() ? "expired" : null);
      listenToOtherTabs();
      return;
    }
    if (mode.value !== "session" || sessionState.value === "otherUser") return;
    sessionState.value = "loggedOut";
    // Another tab may have logged in while this one slept and heard nothing
    void takeNewSession(null);
  }

  function onWaiting(): void {
    if (mode.value === "session" && sessionState.value === "ok") sessionState.value = "waiting";
  }

  function onAnswer(): void {
    if (mode.value === "session" && sessionState.value === "waiting") sessionState.value = "ok";
  }

  /**
   * "Mit Home Assistant anmelden": HA's own page in this tab, then back here.
   *
   * @returns false when the backend refused the start; the page then stays and says why.
   */
  async function login(): Promise<boolean> {
    reason.value = null;
    const start = await startLogin();
    if (start.kind === "refused") {
      reason.value = "refused";
      return false;
    }
    goTo(start.url);
    return true;
  }

  /**
   * "Neu anmelden" while working: HA's page in a new window, so the work here stays; that window
   * tells this one through the channel and closes itself.
   */
  function relogin(): void {
    const opened = openLoginWindow();
    isWindowBlocked.value = opened === null;
    if (!opened) return;
    // A refused start: HomeAce's login page in that window says why, with "Fenster schließen"
    void startLogin().then((start) =>
      opened.location.assign(start.kind === "go" ? start.url : addressWithCode(REFUSED_CODE)),
    );
  }

  /** Ends the session here and at HA, then shows the login page on a fresh page, in every tab. */
  async function logout(): Promise<void> {
    try {
      // The key this browser holds now: another tab may have logged in anew a moment ago, and that
      // login is the one that must end
      const key = readStoredKey() ?? currentSessionKey();
      const headers = key ? { [SESSION_KEY_HEADER]: key } : undefined;
      await apiFetch<null>({ path: LOGOUT_PATH, options: { method: "POST", headers } });
    } catch (error) {
      // Already gone counts as logged out; anything else keeps the page as it is (toast by caller)
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }

    rememberLogin(false);
    removeStoredKey();
    tellLoggedOut();
    showLoggedOut();
  }

  /** A fresh page forgets everything of this user in memory (a shared computer). */
  function showLoggedOut(): void {
    forgetSessionKey();
    isLeaving.value = true;
    replacePage(addressWithCode(LOGGED_OUT_CODE));
  }

  /** The login window closes itself after the login; this button is for when it did not work. */
  function closeLoginWindow(): void {
    closeThisWindow();
  }

  function listenToOtherTabs(): void {
    if (mode.value === "app") return;
    listenToTabs({
      onLoggedIn: (key) => {
        if (mode.value === "session") void takeNewSession(key);
        // The login page starts anew with the kept key; without one it would only come back here
        else if (readStoredKey()) reloadPage();
      },
      // Asked about the unsaved work of every tab already (SettingsLoginAccount)
      onLoggedOut: () => {
        if (mode.value === "session" && !isLeaving.value) showLoggedOut();
      },
    });
  }

  /**
   * Another tab or the login window logged in: its key is in the storage, or came along when that
   * took none. The same user goes on without a word, whether this tab had noticed the end of its
   * login or not. Another user gets a fresh page, or a strip while unsaved work stands here.
   */
  async function takeNewSession(handedKey: string | null): Promise<void> {
    const key = handedKey ?? readStoredKey();
    if (!key || key === currentSessionKey() || key === askedKey) return;

    askedKey = key;
    const check = await checkSession(key);
    // A newer login came in while this one was asked about
    if (askedKey !== key) return;
    askedKey = null;
    if (check.kind !== "loggedIn" || isLeaving.value) return;

    if (check.userId === userId.value) {
      setSessionKey(key);
      sessionState.value = "ok";
      userName.value = check.userName;
      isWindowBlocked.value = false;
      renewals.value += 1;
    } else if (hasUnsavedWorkHere()) {
      otherUserName.value = check.userName;
      sessionState.value = "otherUser";
    } else goOnAsOtherUser();
  }

  /** A fresh page as the user who is logged in now; what stood here is gone. */
  function goOnAsOtherUser(): void {
    forgetSessionKey();
    isLeaving.value = true;
    replacePage(addressWithCode(SWITCHED_CODE));
  }

  return {
    mode,
    sessionState,
    userId,
    userName,
    otherUserName,
    hasSwitchedUser,
    renewals,
    reason,
    isLoginWindow,
    isLeaving,
    isWindowBlocked,
    isContainer,
    canUseApi,
    init,
    login,
    relogin,
    logout,
    goOnAsOtherUser,
    closeLoginWindow,
  };
});
