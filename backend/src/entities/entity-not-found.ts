import { NotFoundException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { isHaStarting } from "../ha/ha-starting";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { HA_COMMAND } from "../ha/ha.constants";
import { MESSAGE_ID } from "../messages/message-ids";

export function notFound(entityId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.entityNotFound, details: { params: { entityId } } }),
  );
}

/**
 * The error for an entity HA has neither a state nor a registry entry of. While HA starts that only
 * means "not loaded yet", so nobody may take it for deleted: HA is not reachable yet.
 */
export async function absenceOf({
  entityId,
  ha,
}: {
  entityId: string;
  ha: HaConnectionService;
}): Promise<Error> {
  const isStarting = await isHaStarting(() => ha.call({ type: HA_COMMAND.getConfig }));

  return isStarting
    ? new HaUnreachableError(`Home Assistant is still starting and has no ${entityId} yet`)
    : notFound(entityId);
}
