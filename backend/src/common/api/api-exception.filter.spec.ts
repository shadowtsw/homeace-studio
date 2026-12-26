import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { OwnHistoryBrokenError } from "src/blueprints/own/own-history-broken.error";
import { DemoLimitError } from "src/demo/demo-limit.error";
import { HaAnswerTooLargeError } from "src/ha/ha-answer-too-large.error";
import { HaTimeoutError } from "src/ha/ha-timeout.error";
import { HaTokenRejectedError } from "src/ha/ha-token-gate";
import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { MESSAGE_ID } from "src/messages/message-ids";
import { ApiExceptionFilter } from "./api-exception.filter";
import { apiError } from "./api-response";

function captureResponse(exception: unknown) {
  const response = { status: jest.fn(), json: jest.fn() };
  response.status.mockReturnValue(response);

  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;

  new ApiExceptionFilter().catch(exception, host);

  const [status] = response.status.mock.calls[0] as [number];
  const [body] = response.json.mock.calls[0] as [unknown];

  return { status, body };
}

describe("ApiExceptionFilter", () => {
  it("keeps the 4xx status of a body parser error instead of a server error", () => {
    // What express's body parser throws for a body over its limit
    const tooLarge = Object.assign(new Error("request entity too large"), {
      status: 413,
      expose: true,
      type: "entity.too.large",
    });

    expect(captureResponse(tooLarge)).toEqual({
      status: 413,
      body: { message: "PAYLOAD_TOO_LARGE", error: true, data: null },
    });
  });

  it("never takes a status from an error that does not expose it", () => {
    const internal = Object.assign(new Error("boom"), { status: 404 });
    const log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    expect(captureResponse(internal).status).toBe(500);
    log.mockRestore();
  });

  it("keeps the message ID and details of apiError payloads", () => {
    const exception = new NotFoundException(
      apiError({ message: MESSAGE_ID.notFound, details: { params: { id: "booking-1" } } }),
    );

    expect(captureResponse(exception)).toEqual({
      status: 404,
      body: {
        message: "NOT_FOUND",
        error: true,
        data: { params: { id: "booking-1" } },
      },
    });
  });

  it("sends data null when the payload has no details", () => {
    const exception = new ConflictException(apiError({ message: MESSAGE_ID.conflict }));

    expect(captureResponse(exception).body).toEqual({
      message: "CONFLICT",
      error: true,
      data: null,
    });
  });

  it("falls back to a generic ID for free-text messages", () => {
    const exception = new BadRequestException("Unexpected token in JSON");

    expect(captureResponse(exception)).toEqual({
      status: 400,
      body: { message: "VALIDATION_FAILED", error: true, data: null },
    });
  });

  it("uses REQUEST_FAILED for other client errors", () => {
    const { status, body } = captureResponse(new ForbiddenException());

    expect(status).toBe(403);
    expect(body).toEqual({
      message: "REQUEST_FAILED",
      error: true,
      data: null,
    });
  });

  it("answers unexpected errors with 500 and no details", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    const { status, body } = captureResponse(new Error("database is down"));

    expect(status).toBe(500);
    expect(body).toEqual({
      message: "INTERNAL_ERROR",
      error: true,
      data: null,
    });
    expect(logError.mock.calls).toHaveLength(1);
    logError.mockRestore();
  });

  it("answers a body parser's client error with its own status, not logged as an error", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const tooLarge = Object.assign(new Error("request entity too large"), {
      status: 413,
      expose: true,
      type: "entity.too.large",
    });

    const { status, body } = captureResponse(tooLarge);

    expect(status).toBe(413);
    expect(body).toEqual({ message: "PAYLOAD_TOO_LARGE", error: true, data: null });
    expect(logError).not.toHaveBeenCalled();
    logError.mockRestore();
  });

  it("keeps 500 for an error that does not mark itself as a client's", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    expect(captureResponse(Object.assign(new Error("x"), { status: 413 })).status).toBe(500);
    expect(
      captureResponse(Object.assign(new Error("x"), { status: 503, expose: true })).status,
    ).toBe(500);
    logError.mockRestore();
  });

  it("answers HA's missing answer with 504 HA_TIMEOUT, a warning instead of an error", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const { status, body } = captureResponse(new HaTimeoutError('the command "config/x"'));

    expect(status).toBe(504);
    expect(body).toEqual({ message: MESSAGE_ID.haTimeout, error: true, data: null });
    expect(logError).not.toHaveBeenCalled();
    expect(logWarn).toHaveBeenCalledTimes(1);
    logError.mockRestore();
    logWarn.mockRestore();
  });

  it("answers a token HA refused with 503 HA_TOKEN_REFUSED, logged once by the gate, not here", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    const { status, body } = captureResponse(new HaTokenRejectedError(60_000));

    expect(status).toBe(503);
    expect(body).toEqual({ message: MESSAGE_ID.haTokenRefused, error: true, data: null });
    expect(logError).not.toHaveBeenCalled();
    logError.mockRestore();
  });

  it("answers HA gone in the middle (restart) with 503 HA_UNREACHABLE, a warning (Fund 85 c)", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const { status, body } = captureResponse(new HaUnreachableError("Home Assistant disconnected"));

    expect(status).toBe(503);
    expect(body).toEqual({ message: MESSAGE_ID.haUnreachable, error: true, data: null });
    expect(logError).not.toHaveBeenCalled();
    expect(logWarn).toHaveBeenCalledTimes(1);
    logError.mockRestore();
    logWarn.mockRestore();
  });

  it("says to save again when HA dropped away under a save place (Session 146 point 4)", () => {
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const gone = new HaUnreachableError("Home Assistant disconnected");
    gone.isWhileSaving = true;

    const { status, body } = captureResponse(gone);

    expect(status).toBe(503);
    expect(body).toEqual({ message: MESSAGE_ID.haUnreachableSaving, error: true, data: null });
    logWarn.mockRestore();
  });

  it("answers a too large answer of HA with 502 HA_ANSWER_TOO_LARGE and the limit in MB", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const { status, body } = captureResponse(
      new HaAnswerTooLargeError({
        what: 'the command "automation/config"',
        maxBytes: 8 * 1024 * 1024,
      }),
    );

    expect(status).toBe(502);
    expect(body).toEqual({
      message: MESSAGE_ID.haAnswerTooLarge,
      error: true,
      data: { params: { maxMb: 8 } },
    });
    expect(logError).not.toHaveBeenCalled();
    // HaConnectionService and HaRestService log it where they find it: here it would be twice
    expect(logWarn).not.toHaveBeenCalled();
    logError.mockRestore();
    logWarn.mockRestore();
  });

  it("names no flow when another answer of HA passes the general limit", () => {
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const { status, body } = captureResponse(
      new HaAnswerTooLargeError({ what: 'the command "get_states"', maxBytes: 64 * 1024 * 1024 }),
    );

    expect(status).toBe(502);
    expect(body).toEqual({
      message: MESSAGE_ID.haAnswerTooLargeGeneral,
      error: true,
      data: { params: { maxMb: 64 } },
    });
    logWarn.mockRestore();
  });

  it("answers a full demo home with 409 DEMO_LIMIT_REACHED, a warning instead of an error", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const { status, body } = captureResponse(new DemoLimitError("entries"));

    expect(status).toBe(409);
    expect(body).toEqual({ message: MESSAGE_ID.demoLimitReached, error: true, data: null });
    expect(logError).not.toHaveBeenCalled();
    expect(logWarn).toHaveBeenCalledTimes(1);
    logError.mockRestore();
    logWarn.mockRestore();
  });

  it("logs a full demo home once per kind, however often it is hit", () => {
    const logWarn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const response = { status: jest.fn(), json: jest.fn() };
    response.status.mockReturnValue(response);
    const host = {
      switchToHttp: () => ({ getResponse: () => response }),
    } as unknown as ArgumentsHost;
    const filter = new ApiExceptionFilter();

    for (let n = 0; n < 5; n++) filter.catch(new DemoLimitError("entries"), host);
    filter.catch(new DemoLimitError("areas"), host);

    expect(logWarn).toHaveBeenCalledTimes(2);
    expect(response.status).toHaveBeenCalledTimes(6);
    expect(response.status).toHaveBeenLastCalledWith(409);
    logWarn.mockRestore();
  });

  it("says an unreadable version file by its name, 409 and no server error (finding 6 v2)", () => {
    const logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    const { status, body } = captureResponse(
      new OwnHistoryBrokenError("automation-aG9tZWFjZS9iYWQueWFtbA.json.gz", "unexpected end"),
    );

    expect(status).toBe(409);
    expect(body).toEqual({
      message: MESSAGE_ID.blueprintVersionsBroken,
      error: true,
      data: { params: { file: "automation-aG9tZWFjZS9iYWQueWFtbA.json.gz" } },
    });
    expect(logError).not.toHaveBeenCalled();
    logError.mockRestore();
  });
});
