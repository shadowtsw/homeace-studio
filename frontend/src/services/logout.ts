import { rememberLogin } from "@/utils/auth/rememberedLogin";
import { isRecord } from "@/utils/record";

import { API_BASE_URL, apiFetch, ApiError } from "./api";
import { tellLoggedOut } from "./authTabs";
import { LOGOUT_PATH } from "./session";
import { newestKey, removeStoredKey, SESSION_KEY_HEADER } from "./sessionKey";

/**
 * Ends the login this browser has now, here and at HA. One that is gone already counts as ended.
 * The backend puts back before what a scene trial switched, in whichever tab, so this page may close.
 *
 * @returns Whether those devices are back; if not, HA did not answer.
 * @throws ApiError when it did not end: the page then stays as it is.
 */
export async function endLogin(): Promise<boolean> {
  try {
    const ended = await apiFetch<unknown>({ path: LOGOUT_PATH, options: logoutRequest() });
    return !(isRecord(ended) && ended.areScenesBack === false);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
    return true;
  }
}

/** The same while the page closes: `keepalive` lets the request outlive it. Nobody hears the answer. */
export function endLoginOnLeave(): void {
  void fetch(`${API_BASE_URL}${LOGOUT_PATH}`, { ...logoutRequest(), keepalive: true }).catch(
    () => undefined,
  );
}

function logoutRequest(): RequestInit {
  const key = newestKey();

  return { method: "POST", headers: key ? { [SESSION_KEY_HEADER]: key } : {} };
}

/**
 * The login has ended: this browser keeps nothing of it, and the other tabs hear it, with what
 * {@link endLogin} said about the scenes, so that all of them show the same sentence.
 */
export function forgetLogin(areScenesBack: boolean): void {
  rememberLogin(false);
  removeStoredKey();
  tellLoggedOut(areScenesBack);
}
