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
 * the same host receives, could send or overwrite a cookie, but cannot read the key HomeAce's own
 * page holds. The page gets the key once, for the one-time code on its address (`login-codes.ts`).
 * For the same reason the cookie's name ends with a mark of HOMEACE_URL (`sessionCookieName`): two
 * HomeAce on one host, e.g. one for tests, would log each other out in turn (D17).
 */
export const SESSION_COOKIE_PREFIX = "homeace_session_";
export const SESSION_KEY_HEADER = "x-homeace-session";
/**
 * Ties a login start to the browser that started it (no login planted by another page). One cookie
 * per start, named after its state, so two tabs that log in at once keep theirs (D10).
 */
export const LOGIN_COOKIE_PREFIX = "homeace_login_";

/** Random bytes of every session ID, key, state and code: 256 bits. */
export const SECRET_BYTES = 32;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const AUTH_TIMING = {
  /** A login started must come back within this time. */
  stateTtlMs: 10 * MINUTE_MS,
  /** The page exchanges the code on its address right after loading. */
  loginCodeTtlMs: MINUTE_MS,
  /** A session ends this long after the login, however much it is used (owner 27.12.2026). */
  sessionMs: 7 * DAY_MS,
  /** Admin and active are asked of HA again after this time (decision 01.12.: at most 5 min). */
  recheckMs: 5 * MINUTE_MS,
  /** One more code may be refused after this time; an open page asks HA twice as often. */
  refusedCodeMs: 10 * MINUTE_MS,
  /** Every call to HA during login and recheck. */
  haRequestMs: 10_000,
} as const;

export const AUTH_LIMITS = {
  /** Open login starts; more are refused until some expire (nobody fills the memory). */
  pendingStates: 50,
  /** Sessions at once; the one unused longest goes first. */
  sessions: 50,
  /** Login starts per minute, from anybody. */
  loginStartsPerMinute: 20,
  /** Codes HA may refuse in a row before new logins wait (IP ban, `code-exchange.ts`). */
  refusedCodes: 3,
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
/** Name of the one-time code behind the `#` of HomeAce's address: no server or proxy log sees it. */
export const LOGIN_CODE_PARAM = "login-code";
