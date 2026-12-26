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
 * An automation or script that is disabled in HA and in no file HA hands out (a package, another
 * YAML file; 0.17.3, Fund 116): HA does not set it up and HomeAce cannot read it, so nobody can
 * show its flow. It is not gone, and the answer says what is: 404 `FLOW_DISABLED_ELSEWHERE`.
 */
export function disabledElsewhereError(entityId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.flowDisabledElsewhere, details: { params: { entityId } } }),
  );
}

export function isDisabledElsewhere(error: unknown): boolean {
  const response = error instanceof NotFoundException ? error.getResponse() : null;
  return (
    typeof response === "object" &&
    response !== null &&
    "message" in response &&
    response.message === MESSAGE_ID.flowDisabledElsewhere
  );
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
