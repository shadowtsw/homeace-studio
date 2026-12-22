import { ConflictException, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import type { UncountedFlow } from "../stand-still";
import type { BlueprintsService } from "../blueprints.service";
import type { BlueprintStandStillService } from "../stand-still.service";

/**
 * Everyone on a file: HA's users, and the flows that stand still on it. HA does not count those when
 * the file was deleted outside HomeAce (review 16.12., finding 18; counter-review G4), and before
 * 2026 not when it could not load them either (0.17.2, Fund 74); never the disabled ones (Fund 85 b).
 */
export function withStandingStill(
  users: readonly string[],
  { standing, domain, path }: BlueprintRef & { standing: readonly UncountedFlow[] },
): string[] {
  const still = standing.filter((item) => item.domain === domain && item.path === path);
  return [...new Set([...users, ...still.map((item) => item.entityId)])];
}

/** Everyone on a file, also who stands still or is disabled, on one that is gone too (see above). */
export async function usersOnFile(
  {
    blueprints,
    standStill,
  }: {
    blueprints: Pick<BlueprintsService, "users">;
    standStill: Pick<BlueprintStandStillService, "uncounted">;
  },
  ref: BlueprintRef,
): Promise<string[]> {
  const standing = await standStill.uncounted();
  const users = await blueprints.users(ref).catch((error: unknown) => {
    if (error instanceof NotFoundException) return [];
    throw error;
  });
  return withStandingStill(users, { ...ref, standing });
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
