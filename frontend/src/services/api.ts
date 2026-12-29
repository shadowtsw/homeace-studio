import { reportAnswer } from "./authWatch";
import { reportOtherEntry } from "./otherEntryWatch";
import {
  GIVE_UP_REQUEST_MS,
  SLOW_REQUEST_MS,
  reportGivenUpRequest,
  reportSlowRequest,
} from "./requestWatch";
import { currentSessionKey, SESSION_KEY_HEADER, sessionHeaders } from "./sessionKey";

/**
 * Relative on purpose: behind HA ingress the app runs under /api/hassio_ingress/<token>/, and the
 * Supervisor forwards <prefix>/api/... to the add-on. Locally Vite proxies /api to the backend.
 */
export const API_BASE_URL = "api";

/** Status used for ApiError when no HTTP response arrived at all. */
const NO_RESPONSE_STATUS = 0;

/** Built into the frontend: without a backend there is no catalog to ask. */
export const NETWORK_ERROR_ID = "NETWORK_ERROR";
/** Built into the frontend too: HomeAce stopped waiting (services/requestWatch.ts). */
export const NO_ANSWER_ERROR_ID = "NO_ANSWER";
const INTERNAL_ERROR_ID = "INTERNAL_ERROR";

/** Envelope of every backend response (docs/api.md). */
type ApiResponse<T> = {
  message: string;
  error: boolean;
  data: T | null;
  /** Lists of HA only (`HaList`). */
  isHaStarting?: true;
};

/**
 * A list as HA has it. With `isHaStarting` HA had not started yet when it answered: something may be
 * missing without being deleted (docs/api.md, "While Home Assistant starts").
 */
export type HaList<T> = T[] & { isHaStarting?: true };

export type ApiErrorData = {
  params?: Record<string, string | number>;
  fields?: { field: string; message: string }[];
};

export class ApiError extends Error {
  constructor(
    /** Message ID from the backend catalog, e.g. "CATEGORY_NAME_TAKEN". */
    readonly messageId: string,
    readonly status: number,
    readonly data: ApiErrorData | null = null,
  ) {
    super(messageId);
    this.name = "ApiError";
  }
}

const HTTP_NOT_FOUND = 404;

/**
 * HA does not find the automation or script: deleted, or for a moment while HA reloads it
 * (`FLOW_GONE`, 404). The tabs "Ablauf" and "Verlauf" say the same sentence for it.
 */
export const isGone = (error: unknown): boolean =>
  error instanceof ApiError && error.status === HTTP_NOT_FOUND;

/**
 * The automation or script is disabled in HA and in no file HA hands out (a package, another YAML
 * file): HomeAce cannot read it while it is disabled (`FLOW_DISABLED_ELSEWHERE`, also 404). It is
 * not gone, and the tab "Ablauf" says what is (0.17.3, Fund 116).
 */
export const isDisabledElsewhere = (error: unknown): boolean =>
  error instanceof ApiError && error.messageId === "FLOW_DISABLED_ELSEWHERE";

/**
 * Someone else changed the flow, scene or helper in HA since it was loaded; nothing was saved
 * (`FLOW_CHANGED_IN_HA`, the save guard).
 */
export const isChangedInHa = (error: unknown): boolean =>
  error instanceof ApiError && error.messageId === "FLOW_CHANGED_IN_HA";

/** The family of the backend's answers that the entity ID is another entry's by now. */
const OTHER_ENTRY_PREFIX = "ENTRY_HANDED_ON";
const isOtherEntryId = (messageId: string): boolean => messageId.startsWith(OTHER_ENTRY_PREFIX);

/**
 * The entity ID is another entry's in HA by now than the one the page means (services/registryIds.ts);
 * nothing happened. Unlike {@link isChangedInHa} doing it again is never right: what HA has under
 * the entity ID is not a newer version of this entry.
 */
export const isOtherEntry = (error: unknown): boolean =>
  error instanceof ApiError && isOtherEntryId(error.messageId);

const HTTP_BAD_GATEWAY = 502;
/** HA's answer is over HomeAce's limit (sent as 502): the next one is just as large. */
const ANSWER_TOO_LARGE_IDS = ["HA_ANSWER_TOO_LARGE", "HA_ANSWER_TOO_LARGE_GENERAL"];
export const isAnswerTooLarge = (error: unknown): boolean =>
  error instanceof ApiError && ANSWER_TOO_LARGE_IDS.includes(error.messageId);

/**
 * Nobody answered, or HA was away or still starting (502 to 504): nothing is wrong with what was
 * asked for, a moment later it may be there.
 */
export const isPassing = (error: unknown): boolean =>
  error instanceof ApiError &&
  !isAnswerTooLarge(error) &&
  (error.status === NO_RESPONSE_STATUS || error.status >= HTTP_BAD_GATEWAY);

export type ApiFetchOptions = {
  path: string;
  options?: RequestInit;
};

/**
 * Sends a request and returns `data` of the response envelope. All requests go through here.
 *
 * Says once when it takes long and gives up after a while (services/requestWatch.ts).
 *
 * @throws ApiError with the backend's message ID, NETWORK_ERROR when no answer arrived, or
 *   NO_ANSWER when HomeAce stopped waiting.
 */
export async function apiFetch<T>(request: ApiFetchOptions): Promise<T> {
  return (await fetchAnswer<T>(request)).data as T;
}

/** Like {@link apiFetch}, for a list of HA. */
export async function apiFetchList<T>(request: ApiFetchOptions): Promise<HaList<T>> {
  const { data, isHaStarting } = await fetchAnswer<T[]>(request);
  return Object.assign(data ?? [], isHaStarting === true && { isHaStarting });
}

/** @throws ApiError, see {@link apiFetch}. */
async function fetchAnswer<T>({ path, options }: ApiFetchOptions): Promise<ApiResponse<T>> {
  const stop = new AbortController();
  const slowTimer = setTimeout(reportSlowRequest, SLOW_REQUEST_MS);
  const giveUpTimer = setTimeout(() => stop.abort(), GIVE_UP_REQUEST_MS);

  const init = withSessionKey(options);
  const sentKey = new Headers(init?.headers).get(SESSION_KEY_HEADER);

  try {
    let response: Response;

    try {
      response = await fetch(`${API_BASE_URL}${path}`, { ...init, signal: stop.signal });
    } catch {
      throw givenUpOr(stop, new ApiError(NETWORK_ERROR_ID, NO_RESPONSE_STATUS));
    }

    const body = await parseBody<T>(response);

    if (stop.signal.aborted) throw givenUpOr(stop, null);

    const isOk = response.ok && body !== null && !body.error;
    reportAnswer({ ok: isOk, messageId: body?.message ?? null, sentKey });

    if (!isOk) {
      const messageId = body?.message ?? INTERNAL_ERROR_ID;
      if (isOtherEntryId(messageId)) reportOtherEntry();
      throw new ApiError(messageId, response.status, (body?.data as ApiErrorData | null) ?? null);
    }

    return body;
  } finally {
    clearTimeout(slowTimer);
    clearTimeout(giveUpTimer);
  }
}

/**
 * In HomeAce's own container every request carries the key half of the login session
 * (services/sessionKey.ts), unless the caller names one (logging out,
 * a scene trial put back after another login); everywhere else the options
 * stay exactly as the caller gave them.
 */
function withSessionKey(options: RequestInit | undefined): RequestInit | undefined {
  if (currentSessionKey() === null) return options;

  const headers = new Headers(options?.headers);
  for (const [name, value] of Object.entries(sessionHeaders())) {
    if (!headers.has(name)) headers.set(name, value);
  }

  return { ...options, headers };
}

/** After the time limit every failure is "no answer", said once by the app. */
function givenUpOr(stop: AbortController, error: ApiError | null): ApiError {
  if (!stop.signal.aborted && error) return error;

  reportGivenUpRequest();

  return new ApiError(NO_ANSWER_ERROR_ID, NO_RESPONSE_STATUS);
}

type BodyMethod = "POST" | "PATCH" | "PUT";

export type ApiSendOptions = {
  method: BodyMethod;
  path: string;
  body: unknown;
  /** Another login's key than this page's own (services/sessionKey.ts). */
  key?: string | null;
  /** More headers, e.g. whose save it is (services/registryIds.ts). */
  headers?: Record<string, string>;
  /** Still arrives when the page closes right after. */
  keepalive?: boolean;
};

/** Sends a JSON body with POST, PATCH or PUT. */
export function apiSend<T>(options: ApiSendOptions): Promise<T> {
  const { method, path, body, key, headers, keepalive } = options;

  return apiFetch<T>({
    path,
    options: {
      method,
      keepalive,
      headers: {
        ...headers,
        "Content-Type": "application/json",
        ...(key ? { [SESSION_KEY_HEADER]: key } : {}),
      },
      body: JSON.stringify(body),
    },
  });
}

export type ApiPostOptions = Omit<ApiSendOptions, "method" | "body"> & { body?: unknown };

/** Sends a JSON body with POST. */
export function apiPost<T>({ body = {}, ...options }: ApiPostOptions): Promise<T> {
  return apiSend<T>({ method: "POST", body, ...options });
}

/** A proxy error page or an empty body is no envelope; treat it as "no usable answer". */
async function parseBody<T>(response: Response): Promise<ApiResponse<T> | null> {
  try {
    return (await response.json()) as ApiResponse<T>;
  } catch {
    return null;
  }
}
