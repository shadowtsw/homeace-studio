import { API_PREFIX } from "../app.constants";

/**
 * How the guards read a request's path (Session 260 F1). Express routes without regard to case and
 * with or without one trailing slash: "/API/entries/" reaches the handler of "/api/entries". A guard
 * that compares the path as it was written can be walked around, so every guard reads it here.
 *
 * Two questions, answered in opposite directions:
 * - Does it need a session? Rather yes: any spelling that might reach the API counts.
 * - Is it one of the few open routes? Only the exact spellings the router sends there.
 */

const API_ROOT = `/${API_PREFIX}`;
const BACKSLASHES = /\\/g;
const REPEATED_SLASHES = /\/{2,}/g;
/** Path parameters like "/api;x/entries": Express ignores them, a proxy in front may not. */
const PATH_PARAMETERS = /;[^/]*/g;
const ONE_TRAILING_SLASH = /\/$/;

/**
 * The path as the router compares it with a route: lower case, without one trailing slash. Express 5
 * neither decodes nor merges slashes before matching, so nothing else is changed.
 *
 * @example routeKey("/API/Auth/Login/") // "/api/auth/login"
 */
export function routeKey(path: string): string {
  return path.toLowerCase().replace(ONE_TRAILING_SLASH, "");
}

/** "/API//x;y" → "/api/x": lower case, one slash at a time, no path parameters. */
function tidy(path: string): string {
  return path
    .toLowerCase()
    .replace(BACKSLASHES, "/")
    .replace(REPEATED_SLASHES, "/")
    .replace(PATH_PARAMETERS, "");
}

function decodedOrNull(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    // Malformed escapes: the router matches the written form, which tidy() reads already
    return null;
  }
}

/**
 * Whether a path may reach the API, in any spelling: upper case, doubled slashes, backslashes, path
 * parameters, escapes ("/%61pi/…"). Wider than the router on purpose; dot segments ("/x/../api")
 * stay as written, because resolving them could only move a path out of the API, never into it.
 *
 * @example isApiPath("/API/entries") // true
 * @example isApiPath("/assets/index.js") // false
 */
export function isApiPath(path: string): boolean {
  const decoded = decodedOrNull(path);
  const spellings = decoded === null ? [tidy(path)] : [tidy(path), tidy(decoded)];

  return spellings.some((spelling) => spelling === API_ROOT || spelling.startsWith(`${API_ROOT}/`));
}

/**
 * Whether a path reaches exactly one of the given routes below /api, as the router matches them.
 *
 * @param routes - Routes below /api, e.g. ["auth/login"].
 * @example isOneOfRoutes({ path: "/API/AUTH/LOGIN", routes: ["auth/login"] }) // true
 */
export function isOneOfRoutes({
  path,
  routes,
}: {
  path: string;
  routes: readonly string[];
}): boolean {
  const key = routeKey(path);

  return routes.some((route) => key === `${API_ROOT}/${route}`);
}
