import { BadRequestException, type PipeTransform } from "@nestjs/common";

import { isPossibleEntityId } from "../../core/entityId";
import { MESSAGE_ID } from "../../messages/message-ids";
import { apiError } from "../api/api-response";

/**
 * Refuses an entity ID in the path that HA could not have (400 `ENTITY_ID_MALFORMED`), so a strange
 * path never reaches a service, a file name or HA. Never stricter than HA (core
 * `isPossibleEntityId`). The answer does not repeat the value: it came from outside.
 *
 * @example `@Param("entityId", EntityIdPipe) entityId: string`
 */
export class EntityIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    if (isPossibleEntityId(value)) return value;

    throw new BadRequestException(apiError({ message: MESSAGE_ID.entityIdMalformed }));
  }
}
