/**
 * HomeAce in its own container (docs/features/docker-login.md): the page holds the key half of the
 * login session and sends it with every API request; the cookie half travels by itself. Inside HA
 * (ingress), in the demo and locally there is no login: GET /api/auth/session answers 404 there,
 * no key is kept, and no request changes.
 */

/** Header of the key half (backend `auth.constants.ts`). */
export const SESSION_KEY_HEADER = "x-homeace-session";
/** Relative like every API call, so it works below a reverse proxy's folder too. */
const SESSION_URL = "api/auth/session";
/** Starts the login: the backend sends the browser on to HA's own login page. */
export const LOGIN_URL = "api/auth/login";
/** Below API_BASE_URL, for apiPost. */
export const LOGOUT_PATH = "/auth/logout";

/** The session check runs before the app shows anything; it must not keep the page empty. */
export const SESSION_CHECK_MS = 10_000;

/** Message IDs of the session guard (backend `messages/`). */
export const AUTH_MESSAGE = {
  required: "AUTH_REQUIRED",
  haUnreachable: "AUTH_HA_UNREACHABLE",
} as const;

/** The key is random and URL-safe (base64url of 32 bytes); anything else is not taken. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const MAX_NAME_LENGTH = 200;

export type SessionUser = { userId: string; userName: string };

export type SessionCheck =
  /** No login here: inside HA, the demo, local development, or the backend did not answer. */
  | { kind: "app" }
  /** The container asks for a login and this browser has none (or it ended). */
  | { kind: "loggedOut" }
  | ({ kind: "loggedIn" } & SessionUser);

let sessionKey: string | null = null;

/** Only in memory: a reload asks the backend again, nothing of the session sits in the storage. */
export function hasSessionKey(): boolean {
  return sessionKey !== null;
}

/** The header every API request carries in the container; empty everywhere else. */
export function sessionHeaders(): Record<string, string> {
  return sessionKey ? { [SESSION_KEY_HEADER]: sessionKey } : {};
}

export function forgetSessionKey(): void {
  sessionKey = null;
}

/**
 * Asks the backend whether this browser is logged in, with the cookie only. Keeps the key half when
 * it is.
 */
export async function checkSession(): Promise<SessionCheck> {
  let response: Response;
  try {
    response = await fetch(SESSION_URL, {
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(SESSION_CHECK_MS),
    });
  } catch {
    // Without an answer the app starts as always and shows "Keine Verbindung"; a later answer of
    // the session guard still brings the login page (authStore).
    return { kind: "app" };
  }

  if (response.status === 401) return { kind: "loggedOut" };
  if (!response.ok) return { kind: "app" };

  const view = readSessionView(await readJson(response));
  if (!view) return { kind: "loggedOut" };

  sessionKey = view.key;
  return { kind: "loggedIn", userId: view.userId, userName: view.userName };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Builds a fresh object from the envelope's `data`; anything unexpected counts as no session. */
export function readSessionView(body: unknown): (SessionUser & { key: string }) | null {
  if (typeof body !== "object" || body === null) return null;
  const data = (body as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;

  const { userId, userName, key } = data as Record<string, unknown>;
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) return null;
  if (typeof userId !== "string" || userId.length === 0 || userId.length > MAX_NAME_LENGTH) {
    return null;
  }
  const name = typeof userName === "string" ? userName.slice(0, MAX_NAME_LENGTH) : "";

  return { userId, userName: name, key };
}
