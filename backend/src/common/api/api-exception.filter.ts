import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";

import { DemoLimitError } from "src/demo/demo-limit.error";
import { HaTimeoutError } from "src/ha/ha-timeout.error";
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

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (parserClientErrorStatus(exception) ?? HttpStatus.INTERNAL_SERVER_ERROR);

    if (status >= FIRST_SERVER_ERROR_STATUS) {
      this.logger.error(exception);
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
 * The status of a client error from Express's body parsers (`http-errors`, e.g. 413 for a body
 * beyond `API_BODY_LIMIT`, 400 for broken JSON); null for anything else. Only errors that mark
 * themselves as safe to show (`expose`) count, so a server error never passes as a client's.
 */
function parserClientErrorStatus(exception: unknown): number | null {
  if (typeof exception !== "object" || exception === null) return null;

  const { status, expose } = exception as { status?: unknown; expose?: unknown };
  const isClientError =
    expose === true &&
    typeof status === "number" &&
    status >= FIRST_CLIENT_ERROR_STATUS &&
    status < FIRST_SERVER_ERROR_STATUS;

  return isClientError ? status : null;
}

function fallbackMessageId(status: number): MessageId {
  if (status >= FIRST_SERVER_ERROR_STATUS) {
    return MESSAGE_ID.internalError;
  }

  return FALLBACK_MESSAGE_ID_BY_STATUS[status] ?? MESSAGE_ID.requestFailed;
}
