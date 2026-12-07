/**
 * Home Assistant gave no answer within HA_REQUEST_TIMEOUT_MS (WebSocket command or REST request).
 * The API answers it with `504 HA_TIMEOUT` instead of an unexpected error (api-exception.filter.ts):
 * HA may still have done it, so the user is told to look after a reload.
 */
export class HaTimeoutError extends Error {
  constructor(what: string) {
    super(`Home Assistant gave no answer in time for ${what}`);
    this.name = HaTimeoutError.name;
  }
}
