/**
 * HomeAce in its own container (docs/features/docker-login.md): what the page asks the backend about
 * the login. Inside HA (ingress), in the demo and locally there is no login: GET /api/auth/session
 * answers 404 there, no key is kept, and no request changes.
 */
import { reportAdminAnswer } from "./adminWatch";
import {
  isSessionKey,
  readStoredKey,
  SESSION_KEY_HEADER,
  setSessionKey,
  storeKey,
} from "./sessionKey";

/** Relative like every API call, so it works below a reverse proxy's folder too. */
const SESSION_URL = "api/auth/session";
/**
 * The login start: a POST tells where to go (HA's own login page). A GET (a link) only goes home,
 * so another page's image cannot start logins (backend `own-page.ts`).
 */
export const LOGIN_URL = "api/auth/login";
/** Below API_BASE_URL, for apiFetch. */
export const LOGOUT_PATH = "/auth/logout";

/** The session check runs before the app shows anything; it must not keep the page empty. */
export const SESSION_CHECK_MS = 10_000;

/** Message IDs of the session guard and the session check (backend `messages/`). */
export const AUTH_MESSAGE = {
  required: "AUTH_REQUIRED",
  /** The login lives, but this browser did not keep its key half. */
  keyMissing: "AUTH_KEY_MISSING",
  haUnreachable: "AUTH_HA_UNREACHABLE",
  /** HA refused HomeAce's own token; HomeAce asks again only after a restart. */
  haTokenRefused: "HA_TOKEN_REFUSED",
} as const;

const HTTP_UNAUTHORIZED = 401;
/** HomeAce was opened under another address than HOMEACE_URL, or a proxy dropped `Origin`. */
const HTTP_FORBIDDEN = 403;
const MAX_NAME_LENGTH = 200;

export type SessionUser = { userId: string; userName: string };

export type SessionCheck =
  /** No login here: inside HA, the demo, local development, or the backend did not answer. */
  | { kind: "app" }
  /** The container asks for a login and this browser has none, it ended, or the key is missing. */
  | { kind: "loggedOut"; isKeyMissing: boolean }
  | ({ kind: "loggedIn" } & SessionUser);

/** Where a login start leads: an address for the browser, or nowhere from this address. */
export type LoginStart = { kind: "go"; url: string } | { kind: "refused" };

/** How the page starts: like {@link SessionCheck}, plus what the one-time code came to. */
export type SessionStart = {
  check: SessionCheck;
  /**
   * What the code on the address was worth: "used" (a new login, the other tabs should hear of it),
   * "refused", "wrongAddress" (this page is not HOMEACE_URL's), or "none" without one.
   */
  code: "used" | "refused" | "wrongAddress" | "none";
  /** The new login's key when the browser's storage did not take it, for the other tabs. */
  unstoredKey: string | null;
};

/**
 * Opens the page's session: with the one-time code of a login just done, else with the key this
 * browser kept. A refused code (too late, used before) leaves the kept key alone: it may belong to
 * a login of another tab.
 */
export async function startSession(code: string | null): Promise<SessionStart> {
  const redeemed = code ? await redeemLoginCode(code) : "none";
  if (typeof redeemed !== "string") {
    const { userId, userName, key } = redeemed;
    setSessionKey(key);
    const isStored = storeKey(key);

    return {
      check: { kind: "loggedIn", userId, userName },
      code: "used",
      unstoredKey: isStored ? null : key,
    };
  }

  const key = readStoredKey();
  const check = await checkSession(key);
  if (key && check.kind === "loggedIn") setSessionKey(key);

  return { check, code: redeemed, unstoredKey: null };
}

/** Asks who the key belongs to, together with this browser's cookie; does not start to use it. */
export async function checkSession(key: string | null): Promise<SessionCheck> {
  const response = await ask(SESSION_URL, { headers: key ? { [SESSION_KEY_HEADER]: key } : {} });
  // Without an answer the app starts as always and shows "Keine Verbindung"; a later answer of
  // the session guard still brings the login page (authStore).
  if (!response) return { kind: "app" };
  if (response.status === HTTP_UNAUTHORIZED) {
    const body = await readJson(response);
    return { kind: "loggedOut", isKeyMissing: messageOf(body) === AUTH_MESSAGE.keyMissing };
  }
  if (!response.ok) {
    // Inside HA: "not here" lets the page in, a refusal brings its own page (stores/adminStore.ts)
    reportAdminAnswer(messageOf(await readJson(response)));
    return { kind: "app" };
  }

  const user = readSessionUser(await readJson(response));
  return user ? { kind: "loggedIn", ...user } : { kind: "loggedOut", isKeyMissing: false };
}

/** Exchanges the one-time code, with this browser's cookie, for the key half. */
async function redeemLoginCode(
  code: string,
): Promise<(SessionUser & { key: string }) | "refused" | "wrongAddress"> {
  const response = await ask(SESSION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });

  if (response?.status === HTTP_FORBIDDEN) return "wrongAddress";
  const view = response?.ok ? readNewSession(await readJson(response)) : null;

  return view ?? "refused";
}

/**
 * Starts a login (POST, so the browser sends Origin, Session 263 G2) and says where to send the
 * browser: HA's login page, or HomeAce's own address with the reason ("busy"). "refused" (403) means
 * this page is not HOMEACE_URL's: going anywhere would only bring it back here without a word. Without
 * a readable answer the plain start address: the backend sends that home, and a HomeAce that is down
 * shows the browser's own error page, as a link would.
 */
export async function startLogin(): Promise<LoginStart> {
  const response = await ask(LOGIN_URL, { method: "POST" });
  if (response?.status === HTTP_FORBIDDEN) return { kind: "refused" };
  const target = response?.ok ? readStartTarget(await readJson(response)) : null;

  return { kind: "go", url: target ?? LOGIN_URL };
}

/** The address of the start's answer; only http(s), anything else counts as none. */
export function readStartTarget(body: unknown): string | null {
  const url = dataOf(body)?.url;
  if (typeof url !== "string" || !URL.canParse(url)) return null;

  const { protocol, href } = new URL(url);
  return protocol === "https:" || protocol === "http:" ? href : null;
}

/** Who is logged in, as a fresh object; anything unexpected counts as nobody. */
export function readSessionUser(body: unknown): SessionUser | null {
  return readUser(dataOf(body) ?? {});
}

/** A user as a fresh object with only the known fields, or null (an answer, another tab). */
export function readUser({ userId, userName }: Record<string, unknown>): SessionUser | null {
  if (typeof userId !== "string" || userId.length === 0 || userId.length > MAX_NAME_LENGTH) {
    return null;
  }

  return {
    userId,
    userName: typeof userName === "string" ? userName.slice(0, MAX_NAME_LENGTH) : "",
  };
}

/** The answer to the one-time code: who, and a key half of the backend's form. */
export function readNewSession(body: unknown): (SessionUser & { key: string }) | null {
  const user = readSessionUser(body);
  const key = dataOf(body)?.key;

  return user && isSessionKey(key) ? { ...user, key } : null;
}

/** One request of the login itself, before or beside apiFetch; null without an answer. */
async function ask(url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(SESSION_CHECK_MS),
    });
  } catch {
    return null;
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** The envelope's `data` when it is an object. */
function dataOf(body: unknown): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null) return null;
  const { data } = body as { data?: unknown };

  return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : null;
}

function messageOf(body: unknown): string | null {
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : null;
}
