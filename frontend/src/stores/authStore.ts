import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { apiPost, ApiError } from "@/services/api";
import { listenToTabs, tellLoggedIn, tellLoggedOut } from "@/services/authTabs";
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
  setSessionKey,
} from "@/services/sessionKey";
import { takeLoginCode } from "@/utils/auth/loginCode";
import type { LoginReason } from "@/utils/auth/loginReason";
import {
  addressAfterLogout,
  closeThisWindow,
  goTo,
  openWindow,
  replacePage,
  takeReasonFromAddress,
} from "@/utils/auth/pageAddress";
import { rememberLogin, wasLoggedIn } from "@/utils/auth/rememberedLogin";

/**
 * Where the page stands: the app as always (inside HA, demo, local), the login page of the
 * container, or working in the container with a session.
 */
export type AuthMode = "app" | "login" | "session";

/** While working in the container: all fine, the login ended, or HA cannot confirm it right now. */
export type SessionState = "ok" | "loggedOut" | "waiting";

/** What the window "Neu anmelden" shows until the login start answered. */
const EMPTY_PAGE = "about:blank";
/** Name of the window "Neu anmelden" opens; it closes itself after the login. */
const LOGIN_WINDOW_NAME = "homeace-login";
/** Set on the opener, so the window it opened knows it is the login window (not any other tab). */
const LOGIN_WINDOW_MARK = "homeaceLoginWindow";

type MarkedWindow = Window & { [LOGIN_WINDOW_MARK]?: Window | null };

/**
 * The login with Home Assistant when HomeAce runs in its own container (docs/features/docker-login.md).
 * Inside HA nothing of this shows: the mode stays "app".
 */
export const useAuthStore = defineStore("auth", () => {
  const mode = ref<AuthMode>("app");
  const sessionState = ref<SessionState>("ok");
  const userName = ref("");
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

  /** Before the app shows anything (main.ts): which page, and the reason from HA's way back. */
  async function init(): Promise<void> {
    const code = takeLoginCode();
    const fromUrl = takeReasonFromAddress();
    isLoginWindow.value = isOpenedForLogin();
    const start = await startSession(code);
    apply({ start, fromUrl });

    watchAuth({ onLoggedOut, onWaiting, onAnswer });
    listenToOtherTabs();

    if (start.check.kind !== "loggedIn") return;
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
    userName.value = check.userName;
    rememberLogin(true);
  }

  /** Why nobody is logged in, when the address does not say. */
  function reasonWithoutSession({ check, code }: SessionStart): LoginReason | null {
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
    } else if (mode.value === "session") sessionState.value = "loggedOut";
  }

  function onWaiting(): void {
    if (mode.value === "session" && sessionState.value === "ok") sessionState.value = "waiting";
  }

  function onAnswer(): void {
    if (mode.value === "session" && sessionState.value === "waiting") sessionState.value = "ok";
  }

  /** "Mit Home Assistant anmelden": HA's own page in this tab, then back here. */
  async function login(): Promise<void> {
    reason.value = null;
    goTo(await startLogin());
  }

  /**
   * "Neu anmelden" while working: HA's page in a new window, so the work here stays; that window
   * tells this one through the channel and closes itself.
   */
  function relogin(): void {
    // Opened empty during the click (browsers allow a window only then), sent on once the start
    // answered
    const opened = openWindow({ url: EMPTY_PAGE, name: LOGIN_WINDOW_NAME });
    isWindowBlocked.value = opened === null;
    (window as MarkedWindow)[LOGIN_WINDOW_MARK] = opened;
    if (opened) void startLogin().then((target) => opened.location.assign(target));
  }

  /** Ends the session here and at HA, then shows the login page on a fresh page. */
  async function logout(): Promise<void> {
    try {
      await apiPost<null>({ path: LOGOUT_PATH });
    } catch (error) {
      // Already gone counts as logged out; anything else keeps the page as it is (toast by caller)
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }

    rememberLogin(false);
    forgetSessionKey();
    removeStoredKey();
    tellLoggedOut();
    // A fresh page forgets everything of this user in memory (a shared computer)
    isLeaving.value = true;
    replacePage(addressAfterLogout());
  }

  /** The login window closes itself after the login; this button is for when it did not work. */
  function closeLoginWindow(): void {
    closeThisWindow();
  }

  function listenToOtherTabs(): void {
    if (mode.value === "app") return;
    listenToTabs({
      onLoggedIn: (key) => {
        if (mode.value === "session" && sessionState.value === "loggedOut") {
          void takeNewSession(key);
        }
      },
      onLoggedOut: () => {
        if (mode.value === "session") sessionState.value = "loggedOut";
      },
    });
  }

  /** Another window logged in: its key is in the storage, or came along when that took none. */
  async function takeNewSession(handedKey: string | null): Promise<void> {
    const key = handedKey ?? readStoredKey();
    if (!key || key === currentSessionKey()) return;

    const check = await checkSession(key);
    if (check.kind !== "loggedIn") return;
    setSessionKey(key);
    sessionState.value = "ok";
    userName.value = check.userName;
    isWindowBlocked.value = false;
  }

  return {
    mode,
    sessionState,
    userName,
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
    closeLoginWindow,
  };
});

function isOpenedForLogin(): boolean {
  try {
    const opener = window.opener as MarkedWindow | null;
    return opener !== null && opener[LOGIN_WINDOW_MARK] === window;
  } catch {
    // Another site opened this tab: not ours
    return false;
  }
}
