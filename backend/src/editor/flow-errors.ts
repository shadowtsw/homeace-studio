import { BadRequestException, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { HaCommandError } from "src/ha/ha-command.error";
import { HaRestError } from "src/ha/ha-rest.service";
import { HA_ERROR_CODE } from "src/ha/ha.constants";
import { MESSAGE_ID } from "src/messages/message-ids";

const HTTP_BAD_REQUEST = 400;

/**
 * HA does not find a flow that was deleted, nor one while it reloads its automations; that is no
 * error of the app, so it becomes 404 `FLOW_GONE` (no error in the log). Every other error stays
 * as it is.
 */
export function toGoneError(error: unknown, entityId: string): unknown {
  if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound) {
    return new NotFoundException(
      apiError({ message: MESSAGE_ID.flowGone, details: { params: { entityId } } }),
    );
  }

  return error;
}

/**
 * HA answers an invalid flow config with 400 and its own reason ("Message malformed: …"). That
 * becomes `FLOW_INVALID` with the reason; every other error stays as it is.
 */
export function toFlowError(error: unknown): unknown {
  if (error instanceof HaRestError && error.status === HTTP_BAD_REQUEST) {
    return new BadRequestException(
      apiError({ message: MESSAGE_ID.flowInvalid, details: { params: { reason: error.message } } }),
    );
  }

  return error;
}
