import { ApiError, apiPost } from "./api";
import type { BlueprintRef } from "./blueprintsService";

/** The backend answers this when the version file of an own blueprint cannot be read. */
export const VERSIONS_BROKEN = "BLUEPRINT_VERSIONS_BROKEN";

/** The version file cannot be read: the tab shows the way out, not a general error. */
export const isVersionsBroken = (error: unknown): boolean =>
  error instanceof ApiError && error.messageId === VERSIONS_BROKEN;

/**
 * "Versionsgeschichte neu beginnen" (review 16.12., finding 6 v2): the unreadable version file is
 * kept aside under another name, never deleted; the next look at the versions starts anew. Answers
 * that name, null when there was nothing to do.
 */
export async function restartOwnVersions(ref: BlueprintRef): Promise<string | null> {
  const answer = await apiPost<{ keptAs: string | null }>({
    path: "/blueprints/own/versions/restart",
    body: { domain: ref.domain, path: ref.path },
  });
  return answer.keptAs;
}
