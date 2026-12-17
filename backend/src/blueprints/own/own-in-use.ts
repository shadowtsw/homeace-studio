import { ConflictException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import { STAND_STILL_REASON, type StandStill } from "../stand-still";

/**
 * Flows standing still on these files because the files were deleted outside HomeAce: HA counts
 * them no more, but they are users all the same. The version of such a file keeps the recipe they
 * can be written again from (review 16.12., finding 18; counter-review G4).
 */
export function standingStillOn(
  standing: readonly StandStill[],
  { domain, paths }: { domain: BlueprintDomain; paths: readonly string[] },
): string[] {
  return standing
    .filter(
      (item) =>
        item.domain === domain &&
        item.reason === STAND_STILL_REASON.missing &&
        paths.includes(item.path),
    )
    .map((item) => item.entityId);
}

/**
 * Refuses deleting a file while flows use it, before anything is deleted.
 *
 * @throws ConflictException `BLUEPRINT_IN_USE` with the path and how many use it.
 */
export function requireNotInUse({ path, count }: { path: string; count: number }): void {
  if (count === 0) return;
  throw new ConflictException(
    apiError({ message: MESSAGE_ID.blueprintInUse, details: { params: { path, count } } }),
  );
}
