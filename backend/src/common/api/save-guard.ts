import { ConflictException } from "@nestjs/common";

import { MESSAGE_ID } from "../../messages/message-ids";
import { sameConfig } from "../utils/same-config";
import { apiError } from "./api-response";

/**
 * 409 `FLOW_CHANGED_IN_HA`: someone changed the entry in HA since the editor loaded it, nothing was
 * saved. One message for flows, scenes and helper settings: its text names the entity, not the kind
 * ("{entityId} wurde inzwischen in Home Assistant geändert …").
 */
export function changedInHa(entityId: string): ConflictException {
  return new ConflictException(
    apiError({ message: MESSAGE_ID.flowChangedInHa, details: { params: { entityId } } }),
  );
}

/**
 * Refuses a save when HA's state is no longer the one the edits started from (`base`, what the
 * editor showed as HA's). Without a base the save overwrites, as before 0.17.0.
 *
 * @throws ConflictException `FLOW_CHANGED_IN_HA` (see {@link changedInHa}).
 */
export function refuseIfChangedInHa({
  entityId,
  base,
  current,
}: {
  entityId: string;
  base: unknown;
  current: unknown;
}): void {
  if (base !== undefined && !sameConfig(base, current)) throw changedInHa(entityId);
}
