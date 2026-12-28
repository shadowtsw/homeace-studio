import { ConflictException } from "@nestjs/common";

import { MESSAGE_ID } from "../../messages/message-ids";
import { sameConfig } from "../utils/same-config";
import { apiError } from "./api-response";

/**
 * 409 `FLOW_CHANGED_IN_HA`: someone changed the entry in HA since the editor loaded it, nothing was
 * saved. One message for flows, scenes and helper settings: its text names the entity, not the kind
 * ("{entityId} wurde inzwischen in Home Assistant geändert …"). The entity ID being another entry's
 * by now has answers of its own (`SameEntryInterceptor`).
 */
export function changedInHa(entityId: string): ConflictException {
  return new ConflictException(
    apiError({ message: MESSAGE_ID.flowChangedInHa, details: { params: { entityId } } }),
  );
}

/** HA's state is no longer the one the edits started from (`base`); without a base never. */
export function isBehindHa({ base, current }: { base: unknown; current: unknown }): boolean {
  return base !== undefined && !sameConfig(base, current);
}

/**
 * Refuses a save when HA's state is no longer the one the edits started from (`base`, what the
 * editor showed as HA's). Without a base the save overwrites, as before 0.17.0.
 *
 * `sent`: what this save would leave in HA, in the shape of `current`. HA already holding exactly
 * that is no change by someone else: an earlier try got through and only its answer was lost (HA
 * dropped away, `503 HA_UNREACHABLE_SAVING`), and saving it again overwrites nobody's work
 * (0.17.3, Session 146). It compares content only, never a live state.
 *
 * @throws ConflictException `FLOW_CHANGED_IN_HA` (see {@link changedInHa}).
 */
export function refuseIfChangedInHa({
  entityId,
  base,
  current,
  sent,
}: {
  entityId: string;
  base: unknown;
  current: unknown;
  sent?: unknown;
}): void {
  if (!isBehindHa({ base, current })) return;
  if (sent !== undefined && sameConfig(sent, current)) return;
  throw changedInHa(entityId);
}
