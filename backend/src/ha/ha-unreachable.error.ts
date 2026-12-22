/**
 * Home Assistant could not be reached, or the connection dropped before its answer (HA restarts,
 * the network is gone). The API answers it with `503 HA_UNREACHABLE` instead of an unexpected
 * error (api-exception.filter.ts; 0.17.3, Fund 85 c). A request sent before the drop may still have
 * been done, and a save of several steps may have done the first ones: so the text says to reload
 * and look, not "nothing saved".
 */
export class HaUnreachableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = HaUnreachableError.name;
  }
}
