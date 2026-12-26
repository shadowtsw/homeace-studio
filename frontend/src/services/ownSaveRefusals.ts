import { ApiError } from "./api";

/** Refusals because the file or its users changed since the plan: the plan is asked again. */
const ASK_AGAIN = new Set([
  "BLUEPRINT_VERSIONS_DROP_CHANGED",
  "BLUEPRINT_GOES_ALONG_MISSING",
  "BLUEPRINT_GOES_ALONG_REFUSED",
  "BLUEPRINT_CANNOT_STAY",
  "BLUEPRINT_SWITCH_REFUSED",
  "BLUEPRINT_OUTSIDE_UNREADABLE",
  "BLUEPRINT_ON_OTHER_VERSION",
]);

/** A save refused because the plan it was told is no longer the one the server makes. */
export function changedSincePlan(error: unknown): boolean {
  return error instanceof ApiError && ASK_AGAIN.has(error.messageId);
}
