import { LOGIN_REASON_PARAM } from "./loginReason";

/**
 * The page's address and windows for the login in HomeAce's own container, in one place (the tests
 * replace these instead of leaving the page).
 */

/**
 * Reads the code of `?login=…` once and takes it off the address, so a reload does not say it again.
 * Only for comparing with the known codes, never to show.
 */
export function takeCodeFromAddress(): string | null {
  const url = new URL(window.location.href);
  const code = url.searchParams.get(LOGIN_REASON_PARAM);
  if (code === null) return null;

  url.searchParams.delete(LOGIN_REASON_PARAM);
  window.history.replaceState(window.history.state, "", url.toString());
  return code;
}

/** HomeAce's address with a code for the fresh page there, e.g. "logged-out" after logging out. */
export function addressWithCode(code: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set(LOGIN_REASON_PARAM, code);
  url.hash = "";
  return url.toString();
}

/** The login page again: another tab logged in, so this one starts with that login. */
export function reloadPage(): void {
  window.location.reload();
}

/** HA's login page in this tab (via the backend's login start). */
export function goTo(url: string): void {
  window.location.assign(url);
}

/** A fresh page that forgets everything in memory; no way back to the old one. */
export function replacePage(url: string): void {
  window.location.replace(url);
}

/** A new window; null when the browser blocked it. */
export function openWindow({ url, name }: { url: string; name: string }): Window | null {
  return window.open(url, name, "popup,width=520,height=720");
}

export function closeThisWindow(): void {
  window.close();
}
