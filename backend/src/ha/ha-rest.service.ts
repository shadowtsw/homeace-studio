import { BadRequestException, Inject, Injectable } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { requireWholeCharacters } from "src/common/utils/half-character";
import { hasUnsafeInteger } from "src/common/utils/unsafe-integer";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { HaEndpoint } from "./ha-endpoint";
import { HaTimeoutError } from "./ha-timeout.error";
import { HA_ENDPOINT, HA_REQUEST_TIMEOUT_MS } from "./ha.constants";

const HTTP_NOT_FOUND = 404;
const PATH_SEPARATOR = "/";
/** What fetch throws when `AbortSignal.timeout` ends the request. */
const TIMEOUT_ERROR_NAME = "TimeoutError";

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

export type HaPostOptions = {
  path: string;
  body: unknown;
};

/**
 * HA's REST API, for the few things the WebSocket API cannot do, like saving an automation
 * into automations.yaml (`/api/config/automation/config/<id>`).
 */
@Injectable()
export class HaRestService {
  constructor(@Inject(HA_ENDPOINT) private readonly endpoint: HaEndpoint) {}

  /**
   * @param path - Below `/api`, e.g. "config/automation/config/1718034411822".
   * @returns The JSON answer, or null when HA does not know the resource (404).
   */
  async get<TResult>(path: string): Promise<TResult | null> {
    const response = await this.send({ method: "GET", path });

    if (response.status === HTTP_NOT_FOUND) return null;

    return (await this.readOrThrow(response)) as TResult;
  }

  /**
   * @throws BadRequestException `NUMBER_NOT_EXACT` when the body holds a number that was rounded
   *   while reading it. Every config the app writes passes here, so none changes a number silently.
   */
  async post<TResult>({ path, body }: HaPostOptions): Promise<TResult> {
    if (hasUnsafeInteger(body)) throw numberNotExact();

    const response = await this.send({ method: "POST", path, body });

    return (await this.readOrThrow(response)) as TResult;
  }

  async delete(path: string): Promise<void> {
    await this.readOrThrow(await this.send({ method: "DELETE", path }));
  }

  /**
   * @throws BadRequestException `VALIDATION_FAILED` before sending, when a text holds half a
   *   character pair (HA would refuse the whole body).
   */
  private send({
    method,
    path,
    body,
  }: {
    method: string;
    path: string;
    body?: unknown;
  }): Promise<Response> {
    requireWholeCharacters(body);

    return fetch(this.endpoint.restUrl + PATH_SEPARATOR + path, {
      method,
      headers: {
        Authorization: `Bearer ${this.endpoint.token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(HA_REQUEST_TIMEOUT_MS),
    }).catch((error: unknown) => {
      // The time limit above: said as "HA did not answer in time", not as an unexpected error
      // A DOMException; checked by name, it is no Error in every runtime (Jest)
      if ((error as { name?: unknown } | null)?.name === TIMEOUT_ERROR_NAME) {
        throw new HaTimeoutError(`${method} ${path.split("?")[0]}`);
      }
      throw error;
    });
  }

  /**
   * HA sends errors as `{ "message": "Message malformed: …" }`, a dialog that refuses fields as
   * `{ "errors": { "entities": "…" } }`.
   */
  private async readOrThrow(response: Response): Promise<unknown> {
    const answer: unknown = await response.json().catch(() => null);

    if (response.ok) return answer;

    const message =
      answer && typeof answer === "object" && "message" in answer
        ? String(answer.message)
        : response.statusText;

    throw new HaRestError(response.status, message, errorsOf(answer));
  }
}
