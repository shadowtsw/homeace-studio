import { HaTimeoutError } from "./ha-timeout.error";
import { HaUnreachableError } from "./ha-unreachable.error";

/**
 * HA is gone or gave no answer in time. Nothing was refused: asked again a moment later the same
 * request may work, so a caller that gives a reason must not name another one for it.
 */
export function isHaAway(error: unknown): error is HaUnreachableError | HaTimeoutError {
  return error instanceof HaUnreachableError || error instanceof HaTimeoutError;
}
