import { rememberLogin } from "@/utils/auth/rememberedLogin";

import { apiFetch, ApiError } from "./api";
import { askTabsToPutBack, tellLoggedOut } from "./authTabs";
import { putSceneTrialBack } from "./sceneTrial";
import { LOGOUT_PATH } from "./session";
import { newestKey, removeStoredKey, SESSION_KEY_HEADER } from "./sessionKey";

/**
 * Ends the login this browser has now, here and at HA. One that is gone already counts as ended.
 * What a scene trial switched goes back before, in every tab: afterwards none of them may any more.
 *
 * @throws ApiError when it did not end: the page then stays as it is.
 */
export async function endLogin(): Promise<void> {
  await Promise.all([putSceneTrialBack(newestKey()), askTabsToPutBack()]);

  const key = newestKey();
  const headers = key ? { [SESSION_KEY_HEADER]: key } : undefined;

  try {
    await apiFetch<null>({ path: LOGOUT_PATH, options: { method: "POST", headers } });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
}

/** The login has ended: this browser keeps nothing of it, and the other tabs hear it. */
export function forgetLogin(): void {
  rememberLogin(false);
  removeStoredKey();
  tellLoggedOut();
}
