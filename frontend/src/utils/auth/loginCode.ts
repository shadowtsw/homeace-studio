/** Name of the one-time code behind the `#` (backend `LOGIN_CODE_PARAM`). */
const LOGIN_CODE_PREFIX = "#login-code=";
/** The backend's codes are base64url; anything else is taken off the address and forgotten. */
const CODE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

let keptCode: string | null = null;

/**
 * Takes the one-time code of a login off the address at once and keeps it for the session check
 * (docs/features/docker-login.md). The router calls this before it reads the address: behind the
 * `#` stand its routes, and the code is none.
 */
export function keepLoginCode(): void {
  const { hash } = window.location;
  if (!hash.startsWith(LOGIN_CODE_PREFIX)) return;

  const code = hash.slice(LOGIN_CODE_PREFIX.length);
  keptCode = CODE_PATTERN.test(code) ? code : null;
  const url = new URL(window.location.href);
  url.hash = "";
  window.history.replaceState(window.history.state, "", url.toString());
}

/** The code this page was opened with, once; null without one. */
export function takeLoginCode(): string | null {
  keepLoginCode();
  const code = keptCode;
  keptCode = null;

  return code;
}
