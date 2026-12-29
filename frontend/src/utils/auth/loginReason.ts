/**
 * Why the login page shows (decision 15.12.2026, package 3 point 2): one line above the button,
 * a warning for problems, neutral otherwise; no line on the first visit.
 */
export type LoginReason =
  /** The HA account is no admin. */
  | "notAdmin"
  /** HA refused the login or could not be reached. */
  | "failed"
  /** Too many logins were started. */
  | "busy"
  /** The login took too long or was started in another tab. */
  | "stale"
  /** The backend refused the start: another address than HOMEACE_URL, or no `Origin` (a proxy). */
  | "refused"
  /** The session ended: 7 days after the login, HomeAce restarted, or ended in HA. */
  | "expired"
  /** The login lives, but the browser did not keep its key half (storage blocked or cleared). */
  | "notKept"
  /** Logged out on purpose. */
  | "loggedOut"
  /** The same, but HA did not put back what a scene trial had switched. */
  | "loggedOutScene";

/** Search parameter on HomeAce's address (backend `LOGIN_PROBLEM_PARAM`). */
export const LOGIN_REASON_PARAM = "login";
/** The page's own code after logging out; the backend never sends it. */
export const LOGGED_OUT_CODE = "logged-out";
/** The same when devices of a scene trial may still be switched. */
export const LOGGED_OUT_SCENE_CODE = "logged-out-scene";
/** The page's own code for the login window when the start was refused. */
export const REFUSED_CODE = "refused";
/** No reason but the fresh page after another user logged in: "Angemeldet als Anna." */
export const SWITCHED_CODE = "switched";

/** Codes on the address → reasons; only these (backend `LOGIN_PROBLEM`, plus the page's own). */
const REASON_BY_CODE: Readonly<Record<string, LoginReason>> = {
  "not-admin": "notAdmin",
  failed: "failed",
  busy: "busy",
  // The backend's "expired" is the login start that timed out, not the session
  expired: "stale",
  [REFUSED_CODE]: "refused",
  [LOGGED_OUT_CODE]: "loggedOut",
  [LOGGED_OUT_SCENE_CODE]: "loggedOutScene",
};

export const LOGIN_REASON_TONE: Readonly<Record<LoginReason, "warn" | "info">> = {
  notAdmin: "warn",
  failed: "warn",
  busy: "warn",
  refused: "warn",
  stale: "info",
  expired: "info",
  notKept: "info",
  loggedOut: "info",
  loggedOutScene: "warn",
};

/** The code for the fresh page after a logout, the same in every tab. */
export function loggedOutCode(areScenesBack: boolean): string {
  return areScenesBack ? LOGGED_OUT_CODE : LOGGED_OUT_SCENE_CODE;
}

/** Anything not on the list is no reason (a hand-made address shows no text of its own). */
export function readLoginReason(code: string | null): LoginReason | null {
  if (code === null || !Object.hasOwn(REASON_BY_CODE, code)) return null;
  return REASON_BY_CODE[code] ?? null;
}
