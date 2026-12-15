import type { CookieOptions, Request, Response } from "express";

import type { AuthConfig } from "./auth-config";
import { AUTH_TIMING, LOGIN_COOKIE, SESSION_COOKIE } from "./auth.constants";

/** Our cookies are base64url: anything else in their place is not ours. */
const COOKIE_VALUE = /^[A-Za-z0-9_-]{1,128}$/;
const COOKIE_SEPARATOR = ";";
const NAME_VALUE_SEPARATOR = "=";

/**
 * One cookie from the request, without a cookie parser. Only a well-formed value counts; a repeated
 * name (a planted second cookie) counts as none.
 */
export function readCookie({ request, name }: { request: Request; name: string }): string | null {
  const header = request.headers.cookie ?? "";
  const values: string[] = [];
  for (const part of header.split(COOKIE_SEPARATOR)) {
    const separatorAt = part.indexOf(NAME_VALUE_SEPARATOR);
    if (separatorAt < 0 || part.slice(0, separatorAt).trim() !== name) continue;
    values.push(part.slice(separatorAt + 1).trim());
  }

  const [value] = values;
  return values.length === 1 && COOKIE_VALUE.test(value) ? value : null;
}

/** The base every cookie of ours shares: never readable by scripts, Secure over https. */
function baseOptions(config: AuthConfig): CookieOptions {
  return { httpOnly: true, secure: config.isSecure, path: new URL(config.clientId).pathname };
}

/**
 * The cookie half of the session. SameSite strict: no other site's page sends it along; HomeAce's
 * own page asks with it right after loading.
 */
export function setSessionCookie({
  response,
  config,
  sessionId,
}: {
  response: Response;
  config: AuthConfig;
  sessionId: string;
}): void {
  response.cookie(SESSION_COOKIE, sessionId, {
    ...baseOptions(config),
    sameSite: "strict",
    maxAge: AUTH_TIMING.sessionIdleMs,
  });
}

/**
 * Ties the login start to this browser. SameSite lax, because HA's page sends the browser back
 * with a top-level navigation, maybe from another site; it lives for the login only.
 */
export function setLoginCookie({
  response,
  config,
  browserKey,
}: {
  response: Response;
  config: AuthConfig;
  browserKey: string;
}): void {
  response.cookie(LOGIN_COOKIE, browserKey, {
    ...baseOptions(config),
    sameSite: "lax",
    maxAge: AUTH_TIMING.stateTtlMs,
  });
}

export function clearCookie({
  response,
  config,
  name,
}: {
  response: Response;
  config: AuthConfig;
  name: string;
}): void {
  response.clearCookie(name, baseOptions(config));
}
