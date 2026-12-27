import { PREFERENCES } from "@/constants/preferences";
import { ownName } from "@/utils/auth/ownFolder";

/**
 * The key half of the login in HomeAce's own container (docs/features/docker-login.md, "Two
 * halves"): in memory for this page's requests, and in this browser's storage, so a reload, another
 * tab or a restarted browser stay logged in. The browser keeps the storage apart by port, unlike the
 * cookie. Inside HA, in the demo and locally there is never a key.
 */

/** Header of the key half (backend `auth.constants.ts`). */
export const SESSION_KEY_HEADER = "x-homeace-session";

/** The key is random and URL-safe (base64url of 32 bytes); anything else is not taken. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

let sessionKey: string | null = null;

export function isSessionKey(value: unknown): value is string {
  return typeof value === "string" && KEY_PATTERN.test(value);
}

/** The key this page works with; null on the login page and where there is no login. */
export function currentSessionKey(): string | null {
  return sessionKey;
}

/** This page works with the key from now on. */
export function setSessionKey(key: string): void {
  sessionKey = key;
}

/** This page forgets its key; the browser's storage stays as it is. */
export function forgetSessionKey(): void {
  sessionKey = null;
}

/** The header every API request carries in the container (the key half); empty everywhere else. */
export function sessionHeaders(): Record<string, string> {
  return sessionKey ? { [SESSION_KEY_HEADER]: sessionKey } : {};
}

/** The key this browser kept, read strictly; null when there is none or the storage is blocked. */
export function readStoredKey(): string | null {
  try {
    const value = localStorage.getItem(storageKey());

    return isSessionKey(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * The key of the login this browser has now: another tab may have logged in anew a moment ago while
 * this page still works with an older key.
 */
export function newestKey(): string | null {
  return readStoredKey() ?? sessionKey;
}

/**
 * Keeps the key of a new login for every tab of this browser.
 *
 * @returns false when the browser keeps nothing (storage blocked or full): the login then lasts as
 *   long as this page.
 */
export function storeKey(key: string): boolean {
  try {
    localStorage.setItem(storageKey(), key);

    return readStoredKey() === key;
  } catch {
    // An earlier key would only be refused at the next start
    removeStoredKey();

    return false;
  }
}

/** Logging out: no tab and no later start finds the key. */
export function removeStoredKey(): void {
  try {
    localStorage.removeItem(storageKey());
  } catch {
    // Storage off: nothing was kept
  }
}

/**
 * Another tab kept the key of a new login. The browser says so once this tab can read it, while the
 * tabs' channel (`authTabs.ts`) may be a moment faster than the storage.
 */
export function onNewStoredKey(listener: () => void): () => void {
  const hear = ({ key, newValue }: StorageEvent): void => {
    if (key === storageKey() && isSessionKey(newValue)) listener();
  };
  window.addEventListener("storage", hear);

  return () => window.removeEventListener("storage", hear);
}

function storageKey(): string {
  return ownName(PREFERENCES.sessionKey.storageKey);
}
