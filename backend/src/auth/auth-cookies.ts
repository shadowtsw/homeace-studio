import { createHash } from "node:crypto";

import type { CookieOptions, Request, Response } from "express";

import type { AuthConfig } from "./auth-config";
import { AUTH_TIMING, LOGIN_COOKIE_PREFIX, SESSION_COOKIE_PREFIX } from "./auth.constants";

/** Our cookies are base64url: anything else in their place is not ours. */
const COOKIE_VALUE = /^[A-Za-z0-9_-]{1,128}$/;
const COOKIE_SEPARATOR = ";";
const NAME_VALUE_SEPARATOR = "=";
/** Characters of the hash in a cookie's name: 96 bits, no two starts or addresses share one. */
const COOKIE_ID_LENGTH = 16;

/** A short mark of a text for a cookie's name; it carries nothing of the text itself. */
const cookieId = (text: string): string =>
  createHash("sha256").update(text).digest("base64url").slice(0, COOKIE_ID_LENGTH);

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
 * The name of the session's cookie, from HomeAce's whole address: another port, http next to https or
 * a folder below the same host each have their own, so two HomeAce on one host stay logged in side
 * by side. The name is no protection; the key half is.
 *
 * @example sessionCookieName({ clientId: "http://nas:8099/", … }) // "homeace_session_" and 16 characters
 */
export function sessionCookieName({ clientId }: Pick<AuthConfig, "clientId">): string {
  return `${SESSION_COOKIE_PREFIX}${cookieId(clientId)}`;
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
  response.cookie(sessionCookieName(config), sessionId, {
    ...baseOptions(config),
    sameSite: "strict",
    maxAge: AUTH_TIMING.sessionMs,
  });
}

/**
 * The name of a login start's cookie, from its state: a hash, so the name carries nothing of the
 * state itself. HA hands the state back on the callback, which then reads and clears only this one.
 *
 * @example loginCookieName("Q2xp…") // "homeace_login_3fZk…" (16 characters after the prefix)
 */
export function loginCookieName(state: string): string {
  return `${LOGIN_COOKIE_PREFIX}${cookieId(state)}`;
}

/**
 * Ties the login start to this browser. SameSite lax, because HA's page sends the browser back
 * with a top-level navigation, maybe from another site; it lives for the login only.
 */
export function setLoginCookie({
  response,
  config,
  state,
  browserKey,
}: {
  response: Response;
  config: AuthConfig;
  state: string;
  browserKey: string;
}): void {
  response.cookie(loginCookieName(state), browserKey, {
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
