import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { requireWholeCharacters } from "src/common/utils/half-character";
import { hasUnsafeInteger } from "src/common/utils/unsafe-integer";
import { MESSAGE_ID } from "src/messages/message-ids";
import { HaBanNotice } from "./ha-ban-notice";
import { HaAnswerTooLargeError } from "./ha-answer-too-large.error";
import type { HaEndpoint } from "./ha-endpoint";
import { HaTimeoutError } from "./ha-timeout.error";
import { HaTokenGate } from "./ha-token-gate";
import { HaUnreachableError } from "./ha-unreachable.error";
import { HA_ANSWER_MAX_BYTES, HA_ENDPOINT, HA_REQUEST_TIMEOUT_MS } from "./ha.constants";

const HTTP_NOT_FOUND = 404;
const HTTP_UNAUTHORIZED = 401;
const PATH_SEPARATOR = "/";
const CONTENT_LENGTH_HEADER = "content-length";
/** What fetch throws when `AbortSignal.timeout` ends the request. */
const TIMEOUT_ERROR_NAME = "TimeoutError";
/** What the Supervisor's proxy answers while Home Assistant restarts or is not up yet. */
const HA_GONE_STATUSES = new Set([502, 503]);

/** Home Assistant answered a REST request with an error status. */
export class HaRestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The fields a dialog refused, by name (HA's own words, English): `{ entities: "…" }`. */
    readonly errors?: Record<string, string>,
  ) {
    super(message);
    this.name = HaRestError.name;
  }
}

/** The refused fields of HA's answer, as text; undefined when it names none. */
function errorsOf(answer: unknown): Record<string, string> | undefined {
  const errors =
    answer && typeof answer === "object" && "errors" in answer ? answer.errors : undefined;

  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return undefined;

  return Object.fromEntries(Object.entries(errors).map(([field, text]) => [field, String(text)]));
}

/** The config holds a number the app cannot write back unchanged. */
export function numberNotExact(): BadRequestException {
  return new BadRequestException(apiError({ message: MESSAGE_ID.numberNotExact }));
}

export type HaGetOptions = {
  /**
   * Larger answers are dropped unread and the request fails with HaAnswerTooLargeError
   * (HA_ANSWER_MAX_BYTES when omitted; HA_FLOW_ANSWER_MAX_BYTES for one flow).
   */
  maxAnswerBytes?: number;
};

export type HaPostOptions = {
  path: string;
  body: unknown;
};

type HaRequest = { method: string; path: string; body?: unknown };

/**
 * HA's REST API, for the few things the WebSocket API cannot do, like saving an automation
 * into automations.yaml (`/api/config/automation/config/<id>`).
 */
@Injectable()
export class HaRestService {
  private readonly logger = new Logger(HaRestService.name);

  /** @param tokenGate - Shared with HaConnectionService; after a refused token HA is left alone. */
  constructor(
    @Inject(HA_ENDPOINT) private readonly endpoint: HaEndpoint,
    private readonly tokenGate = new HaTokenGate(false),
    private readonly banNotice = new HaBanNotice(null),
  ) {}

  /**
   * @param path - Below `/api`, e.g. "config/automation/config/1718034411822".
   * @returns The JSON answer, or null when HA does not know the resource (404).
   * @throws HaAnswerTooLargeError when the answer is larger than `maxAnswerBytes`.
   */
  async get<TResult>(
    path: string,
    { maxAnswerBytes = HA_ANSWER_MAX_BYTES }: HaGetOptions = {},
  ): Promise<TResult | null> {
    const response = await this.send({ method: "GET", path });

    if (response.status === HTTP_NOT_FOUND) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }

    return (await this.readOrThrow({
      response,
      what: `GET ${pathOf(path)}`,
      maxAnswerBytes,
    })) as TResult;
  }

  /**
   * @throws BadRequestException `NUMBER_NOT_EXACT` when the body holds a number that was rounded
   *   while reading it. Every config the app writes passes here, so none changes a number silently.
   */
  async post<TResult>({ path, body }: HaPostOptions): Promise<TResult> {
    if (hasUnsafeInteger(body)) throw numberNotExact();

    const response = await this.send({ method: "POST", path, body });

    return (await this.readOrThrow({ response, what: `POST ${pathOf(path)}` })) as TResult;
  }

  async delete(path: string): Promise<void> {
    const response = await this.send({ method: "DELETE", path });
    await this.readOrThrow({ response, what: `DELETE ${pathOf(path)}` });
  }

  /**
   * @throws BadRequestException `VALIDATION_FAILED` before sending, when a text holds half a
   *   character pair (HA would refuse the whole body).
   */
  private async send({ method, path, body }: HaRequest): Promise<Response> {
    requireWholeCharacters(body);

    return this.tokenGate.ask(() => this.fetchFromHa({ method, path, body }));
  }

  private fetchFromHa({ method, path, body }: HaRequest): Promise<Response> {
    return fetch(this.endpoint.restUrl + PATH_SEPARATOR + path, {
      method,
      headers: {
        Authorization: `Bearer ${this.endpoint.token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(HA_REQUEST_TIMEOUT_MS),
    })
      .then((response) => {
        if (response.status === HTTP_UNAUTHORIZED) {
          // HA answers 401 also when the token's user is no admin (Session 260 F8)
          this.tokenGate.refused(
            `HTTP 401 on ${method} ${pathOf(path)}: token wrong, or its user is no admin`,
          );
        }
        if (response.ok) this.tokenGate.taken();
        return response;
      })
      .catch((error: unknown) => {
        // The time limit above: said as "HA did not answer in time", not as an unexpected error
        // A DOMException; checked by name, it is no Error in every runtime (Jest)
        if ((error as { name?: unknown } | null)?.name === TIMEOUT_ERROR_NAME) {
          throw new HaTimeoutError(`${method} ${pathOf(path)}`);
        }
        // Refused or dropped (HA restarts): said as such, not as an unexpected error (Fund 85 c)
        throw new HaUnreachableError(`Cannot reach Home Assistant for ${method} ${pathOf(path)}`, {
          cause: error,
        });
      });
  }

  /**
   * HA sends errors as `{ "message": "Message malformed: …" }`, a dialog that refuses fields as
   * `{ "errors": { "entities": "…" } }`.
   */
  private async readOrThrow({
    response,
    what,
    maxAnswerBytes = HA_ANSWER_MAX_BYTES,
  }: {
    response: Response;
    what: string;
    maxAnswerBytes?: number;
  }): Promise<unknown> {
    const text = await readLimited({ response, what, maxBytes: maxAnswerBytes }).catch(
      (error: unknown) => {
        // Logged here, where it is found, like on the WebSocket: once, whoever asked
        if (error instanceof HaAnswerTooLargeError) this.logger.warn(error.message);
        throw error;
      },
    );
    const answer = parseOrNull(text);

    if (response.ok) return answer;
    if (HA_GONE_STATUSES.has(response.status)) {
      throw new HaUnreachableError(`Home Assistant is not up for ${what} (${response.status})`);
    }
    if (this.banNotice.isBanned({ status: response.status, text })) {
      throw new HaUnreachableError(`Home Assistant has banned HomeAce's address (${what})`);
    }

    const message =
      answer && typeof answer === "object" && "message" in answer
        ? String(answer.message)
        : response.statusText;

    throw new HaRestError(response.status, message, errorsOf(answer));
  }
}

/** The path without its query, for logs and errors. */
function pathOf(path: string): string {
  return path.split("?")[0] ?? path;
}

function parseOrNull(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * The body as text, read piece by piece: stops reading and throws as soon as it passes
 * `maxBytes`, so a blown-up answer is never held whole, nor parsed.
 *
 * @throws HaAnswerTooLargeError
 */
export async function readLimited({
  response,
  what,
  maxBytes,
}: {
  response: Response;
  what: string;
  maxBytes: number;
}): Promise<string> {
  const tooLarge = (): HaAnswerTooLargeError => new HaAnswerTooLargeError({ what, maxBytes });
  // Said ahead by HA: not even the first piece is read then
  const declared = Number(response.headers.get(CONTENT_LENGTH_HEADER));
  if (declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const pieces: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    pieces.push(value);
  }
  return Buffer.concat(pieces).toString("utf8");
}
