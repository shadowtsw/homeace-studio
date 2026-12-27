import { apiFetch, ApiError } from "./api";
import { LOGOUT_PATH } from "./session";
import { newestKey, SESSION_KEY_HEADER } from "./sessionKey";

/**
 * Ends the login this browser has now, here and at HA. One that is gone already counts as ended.
 *
 * @throws ApiError when it did not end: the page then stays as it is.
 */
export async function endLogin(): Promise<void> {
  const key = newestKey();
  const headers = key ? { [SESSION_KEY_HEADER]: key } : undefined;

  try {
    await apiFetch<null>({ path: LOGOUT_PATH, options: { method: "POST", headers } });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
}
