import {
  LOGGED_OUT_CODE,
  LOGIN_REASON_PARAM,
  readLoginReason,
  type LoginReason,
} from "./loginReason";

/**
 * The page's address and windows for the login in HomeAce's own container, in one place (the tests
 * replace these instead of leaving the page).
 */

/** Reads `?login=…` once and takes it off the address, so a reload does not say it again. */
export function takeReasonFromAddress(): LoginReason | null {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(LOGIN_REASON_PARAM)) return null;

  const found = readLoginReason(url.searchParams.get(LOGIN_REASON_PARAM));
  url.searchParams.delete(LOGIN_REASON_PARAM);
  window.history.replaceState(window.history.state, "", url.toString());
  return found;
}

/** HomeAce's address with "Du bist abgemeldet." for the fresh page after logging out. */
export function addressAfterLogout(): string {
  const url = new URL(window.location.href);
  url.searchParams.set(LOGIN_REASON_PARAM, LOGGED_OUT_CODE);
  url.hash = "";
  return url.toString();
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
