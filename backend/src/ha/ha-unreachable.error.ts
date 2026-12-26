/**
 * Home Assistant could not be reached, or the connection dropped before its answer (HA restarts,
 * the network is gone). The API answers it with `503 HA_UNREACHABLE` instead of an unexpected
 * error (api-exception.filter.ts; 0.17.3, Fund 85 c). A request sent before the drop may still have
 * been done, and a save of several steps may have done the first ones: so the text of a save says
 * to save again, not "nothing saved".
 */
export class HaUnreachableError extends Error {
  /**
   * Thrown under a route marked `@SavePlace()` (set by `SavePlaceInterceptor`): the answer is
   * `503 HA_UNREACHABLE_SAVING`, whose text says to save again.
   */
  isWhileSaving = false;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = HaUnreachableError.name;
  }
}
