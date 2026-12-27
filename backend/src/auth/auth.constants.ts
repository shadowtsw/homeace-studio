/**
 * Login with Home Assistant, only when HomeAce runs as its own container (no Supervisor, no ingress).
 * See docs/features/docker-login.md.
 */

export const AUTH_ENV = {
  /** HomeAce's own address as the browser opens it; also the OAuth client ID. Turns the login on. */
  homeaceUrl: "HOMEACE_URL",
  /** HA's address as the browser opens it (login page); defaults to HA_URL. */
  haPublicUrl: "HA_PUBLIC_URL",
} as const;

/** Injection tokens. */
export const AUTH_CONFIG = Symbol("AUTH_CONFIG");
export const HA_LOGIN_REPOSITORY = Symbol("HA_LOGIN_REPOSITORY");
export const AUTH_CLOCK = Symbol("AUTH_CLOCK");
/** The guard in front of the UI and the API (`ha/request-guard.ts`), worked out once. */
export const REQUEST_GUARD = Symbol("REQUEST_GUARD");
/** HOMEACE_NO_LOGIN_UNSAFE took effect: no login, open on the word of who runs it. */
export const NO_LOGIN_UNSAFE = Symbol("NO_LOGIN_UNSAFE");

/** Route of the controller below /api. */
export const AUTH_ROUTE = "auth";
/** The controller's routes below AUTH_ROUTE; the session guard lets exactly these through. */
export const AUTH_PATH = {
  login: "login",
  callback: "callback",
  session: "session",
  logout: "logout",
} as const;

/** Where HA sends the browser back to, below HOMEACE_URL. */
export const CALLBACK_PATH = "api/auth/callback";

/**
 * The session in two halves, because browsers do not keep cookies apart by port: another service on
 * the same host could send or overwrite a cookie, but cannot read the key HomeAce's own page holds.
 */
export const SESSION_COOKIE = "homeace_session";
export const SESSION_KEY_HEADER = "x-homeace-session";
/**
 * Set by the page ("1") on requests nobody asked for: quiet reloads after live events and the live
 * stream while nobody used the page for a while (Session 263 G4). They do not count as use, so a
 * tab left open still idles out. Only ever makes the page's own session end sooner.
 */
export const BACKGROUND_HEADER = "x-homeace-background";
export const BACKGROUND_MARK = "1";
/**
 * Ties a login start to the browser that started it (no login planted by another page). One cookie
 * per start, named after its state, so two tabs that log in at once keep theirs (D10).
 */
export const LOGIN_COOKIE_PREFIX = "homeace_login_";

/** Random bytes of every session ID, key and state: 256 bits. */
export const SECRET_BYTES = 32;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const AUTH_TIMING = {
  /** A login started must come back within this time. */
  stateTtlMs: 10 * MINUTE_MS,
  /** A session nobody used for this long is gone (decision 01.12.: 7 days). */
  sessionIdleMs: 7 * DAY_MS,
  /** Admin and active are asked of HA again after this time (decision 01.12.: at most 5 min). */
  recheckMs: 5 * MINUTE_MS,
  /** Every call to HA during login and recheck. */
  haRequestMs: 10_000,
} as const;

export const AUTH_LIMITS = {
  /** Open login starts; more are refused until some expire (nobody fills the memory). */
  pendingStates: 50,
  /** Sessions at once; the oldest unused one goes first. */
  sessions: 50,
  /** Login starts per minute, from anybody: junk at the callback never reaches HA (IP ban). */
  loginStartsPerMinute: 20,
  /** HA's answers are small; anything larger is not read. */
  haAnswerBytes: 64 * 1024,
} as const;

/** Codes the callback puts on HomeAce's address (`?login=`) for the page to word. */
export const LOGIN_PROBLEM = {
  notAdmin: "not-admin",
  expired: "expired",
  failed: "failed",
  busy: "busy",
} as const;
export type LoginProblem = (typeof LOGIN_PROBLEM)[keyof typeof LOGIN_PROBLEM];

/** Search parameter of HomeAce's address that carries a {@link LoginProblem}. */
export const LOGIN_PROBLEM_PARAM = "login";
