import { PREFERENCES } from "@/constants/preferences";

/** Only whether this browser was logged in (for "abgelaufen"); nothing of the session itself. */
export function wasLoggedIn(): boolean {
  try {
    return localStorage.getItem(PREFERENCES.wasLoggedIn.storageKey) === "true";
  } catch {
    return false;
  }
}

export function rememberLogin(isIn: boolean): void {
  try {
    if (isIn) localStorage.setItem(PREFERENCES.wasLoggedIn.storageKey, "true");
    else localStorage.removeItem(PREFERENCES.wasLoggedIn.storageKey);
  } catch {
    // Storage off (private mode): the login page then shows no line, nothing else changes
  }
}
