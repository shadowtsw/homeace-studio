import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";

import { OwnHistoryBrokenError } from "src/blueprints/own/own-history-broken.error";
import { logError, stackFrames } from "src/common/utils/log-text";
import { DemoLimitError } from "src/demo/demo-limit.error";
import { HaAnswerTooLargeError } from "src/ha/ha-answer-too-large.error";
import { HaTimeoutError } from "src/ha/ha-timeout.error";
import { HaTokenRejectedError } from "src/ha/ha-token-gate";
import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { HA_FLOW_ANSWER_MAX_BYTES } from "src/ha/ha.constants";
import { isKnownMessageId } from "src/messages/catalog";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import type { ApiResponse } from "./api-response";

/** Statuses from here on are server errors: logged, and never expose details. */
const FIRST_SERVER_ERROR_STATUS: number = HttpStatus.INTERNAL_SERVER_ERROR;
const FIRST_CLIENT_ERROR_STATUS: number = HttpStatus.BAD_REQUEST;

const FALLBACK_MESSAGE_ID_BY_STATUS: Partial<Record<number, MessageId>> = {
  [HttpStatus.BAD_REQUEST]: MESSAGE_ID.validationFailed,
  [HttpStatus.NOT_FOUND]: MESSAGE_ID.notFound,
  [HttpStatus.CONFLICT]: MESSAGE_ID.conflict,
  [HttpStatus.PAYLOAD_TOO_LARGE]: MESSAGE_ID.payloadTooLarge,
};

/**
 * Turns every error into `{ message, error: true, data }` with the native HTTP status.
 * Exceptions created with `apiError(...)` keep their message ID and details;
 * anything else (framework errors, unexpected crashes) gets a generic ID by status.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);
  /** What of the demo home was full, logged once each: a script in a loop must not fill the log. */
  private readonly loggedDemoLimits = new Set<string>();

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    // HA was too slow: not our error, and HA may still have done it (the text says: reload and look)
    if (exception instanceof HaTimeoutError) {
      this.logger.warn(exception.message);
      const answer: ApiResponse = { message: MESSAGE_ID.haTimeout, error: true, data: null };
      response.status(HttpStatus.GATEWAY_TIMEOUT).json(answer);
      return;
    }

    // HA refused HA_TOKEN a short while ago (ha-token-gate.ts, which logs it once): said as such
    if (exception instanceof HaTokenRejectedError) {
      const answer: ApiResponse = { message: MESSAGE_ID.haTokenRefused, error: true, data: null };
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json(answer);
      return;
    }

    // HA restarts or is gone (Fund 85 c): not our error either. Under a save place a sent request
    // may have been done, and a save of several steps its first ones: that text says to save again;
    // everything else (start, delete, on/off, reading) says to try again (Session 146 point 4)
    if (exception instanceof HaUnreachableError) {
      this.logger.warn(exception.message);
      const message = exception.isWhileSaving
        ? MESSAGE_ID.haUnreachableSaving
        : MESSAGE_ID.haUnreachable;
      const answer: ApiResponse = { message, error: true, data: null };
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json(answer);
      return;
    }

    // HA sent more than the app reads (ha.constants.ts): not our error, and nothing was parsed.
    // Only one flow is read with the narrow limit (a blueprint is refused as "limit" before), so
    // that text names the flow and where to edit it; any other answer gets the general text.
    // Not logged here: HaConnectionService and HaRestService log it where they find it, also when
    // no request of the app reaches this filter (a blueprint check, a snapshot).
    if (exception instanceof HaAnswerTooLargeError) {
      const isFlow = exception.maxBytes <= HA_FLOW_ANSWER_MAX_BYTES;
      const answer: ApiResponse = {
        message: isFlow ? MESSAGE_ID.haAnswerTooLarge : MESSAGE_ID.haAnswerTooLargeGeneral,
        error: true,
        data: { params: { maxMb: exception.maxMb } },
      };
      response.status(HttpStatus.BAD_GATEWAY).json(answer);
      return;
    }

    // The invented home of the demo is full, whichever way it was hit (demo/fake-ha/limits.ts)
    if (exception instanceof DemoLimitError) {
      if (!this.loggedDemoLimits.has(exception.what)) {
        this.loggedDemoLimits.add(exception.what);
        this.logger.warn(`${exception.message} (logged once until the demo restarts)`);
      }
      const answer: ApiResponse = { message: MESSAGE_ID.demoLimitReached, error: true, data: null };
      response.status(HttpStatus.CONFLICT).json(answer);
      return;
    }

    // The version file of an own blueprint cannot be read (finding 6 v2): said with its name, the
    // repository already logged it; "Versionsgeschichte neu beginnen" is the way out
    if (exception instanceof OwnHistoryBrokenError) {
      const answer: ApiResponse = {
        message: MESSAGE_ID.blueprintVersionsBroken,
        error: true,
        data: { params: { file: exception.file } },
      };
      response.status(HttpStatus.CONFLICT).json(answer);
      return;
    }

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (clientErrorStatusOf(exception) ?? HttpStatus.INTERNAL_SERVER_ERROR);

    // Masked like every foreign text in the log: an error of HA can carry a name with a line break
    if (status >= FIRST_SERVER_ERROR_STATUS) {
      this.logger.error(logError(exception), stackFrames(exception));
    }

    response.status(status).json(this.toApiResponse({ exception, status }));
  }

  private toApiResponse({
    exception,
    status,
  }: {
    exception: unknown;
    status: number;
  }): ApiResponse {
    const payload = exception instanceof HttpException ? exception.getResponse() : null;

    if (!hasKnownMessageId(payload)) {
      return { message: fallbackMessageId(status), error: true, data: null };
    }

    const { message, ...details } = payload;
    const hasDetails = Object.keys(details).length > 0;

    return { message, error: true, data: hasDetails ? details : null };
  }
}

function hasKnownMessageId(
  payload: unknown,
): payload is { message: MessageId } & Record<string, unknown> {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }

  return isKnownMessageId((payload as { message?: unknown }).message);
}

/**
 * The 4xx status of an error the body parser throws (body too large, broken JSON): it marks them
 * with `expose: true`. They are the client's, not a server error.
 */
function clientErrorStatusOf(exception: unknown): number | null {
  if (typeof exception !== "object" || exception === null) return null;
  const { status, expose } = exception as { status?: unknown; expose?: unknown };
  const isClientError =
    typeof status === "number" &&
    status >= FIRST_CLIENT_ERROR_STATUS &&
    status < FIRST_SERVER_ERROR_STATUS;
  return isClientError && expose === true ? status : null;
}

function fallbackMessageId(status: number): MessageId {
  if (status >= FIRST_SERVER_ERROR_STATUS) {
    return MESSAGE_ID.internalError;
  }

  return FALLBACK_MESSAGE_ID_BY_STATUS[status] ?? MESSAGE_ID.requestFailed;
}
