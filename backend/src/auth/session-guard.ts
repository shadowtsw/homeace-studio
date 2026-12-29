import { HttpStatus, Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

import type { ApiResponse } from "../common/api/api-response";
import { logError } from "../common/utils/log-text";
import { LIVE_STREAM_ROUTE } from "../live/live.constants";
import { MESSAGE_ID, type MessageId } from "../messages/message-ids";
import { INGRESS_USER_HEADER } from "../preferences/ha-user";
import { HaTokenRejectedError } from "../ha/ha-token-gate";
import { isApiPath, isOneOfRoutes } from "./api-path";
import type { AuthConfig } from "./auth-config";
import { readCookie, sessionCookieName } from "./auth-cookies";
import { AUTH_PATH, AUTH_ROUTE, SESSION_KEY_HEADER } from "./auth.constants";
import type { AuthService } from "./auth.service";
import { HaLoginUnreachableError } from "./repositories/login.repository";
import { noteLogin } from "./request-login";
import type { AuthSession } from "./session-store";
import { watchStream } from "./stream-watch";

/** The login routes, exactly: they check what they need themselves. */
const OPEN_ROUTES = Object.values(AUTH_PATH).map((path) => `${AUTH_ROUTE}/${path}`);
const STREAM_ROUTES = [LIVE_STREAM_ROUTE];
const USER_HEADERS = Object.values(INGRESS_USER_HEADER);

export type SessionGuardOptions = { auth: AuthService; config: AuthConfig; logger?: Logger };

/**
 * Middleware for HomeAce in its own container (HOMEACE_URL): every API request needs both halves of
 * a session. The UI's files stay open (they hold nothing of the home), the login routes too.
 *
 * The user then travels in the same headers ingress uses inside HA, so the rest of the app reads
 * them as always. Headers of that name from outside are removed first: nobody can claim a user.
 *
 * The path is read the way Express routes (api-path.ts): "/API/entries" needs a session too
 * (Session 260 F1). An open live stream stays tied to its session (stream-watch.ts, F2).
 */
export function createSessionGuard({
  auth,
  config,
  logger = new Logger("SessionGuard"),
}: SessionGuardOptions): (request: Request, response: Response, next: NextFunction) => void {
  const cookieName = sessionCookieName(config);

  return (request, response, next) => {
    removeUserHeaders(request);
    const { path } = request;
    if (!isApiPath(path) || isOneOfRoutes({ path, routes: OPEN_ROUTES })) {
      next();
      return;
    }

    void checkSession({ auth, request, cookieName }).then(
      (outcome) => {
        if ("refusal" in outcome) {
          refuse({ response, message: outcome.refusal });
          return;
        }
        if (isOneOfRoutes({ path, routes: STREAM_ROUTES })) {
          watchStream({ auth, response, session: outcome });
        }
        next();
      },
      (error: unknown) => {
        logger.error(`Session check failed: ${logError(error)}`);
        refuse({ response, message: MESSAGE_ID.internalError });
      },
    );
  };
}

/** The session, or what the refusal says. */
type CheckOutcome = AuthSession | { refusal: Refusal };

async function checkSession({
  auth,
  request,
  cookieName,
}: {
  auth: AuthService;
  request: Request;
  cookieName: string;
}): Promise<CheckOutcome> {
  const id = readCookie({ request, name: cookieName });
  const key = request.header(SESSION_KEY_HEADER);
  if (!id || !key) return { refusal: MESSAGE_ID.authRequired };

  try {
    const session = await auth.findSession({ id, key });
    if (!session) return { refusal: MESSAGE_ID.authRequired };

    request.headers[INGRESS_USER_HEADER.id] = session.userId;
    request.headers[INGRESS_USER_HEADER.displayName] = session.userName;
    noteLogin({ request, session });
    return session;
  } catch (error) {
    // No way in while HA cannot confirm the login (decision 01.12.: no backdoor when HA is away)
    if (error instanceof HaLoginUnreachableError) return { refusal: MESSAGE_ID.authHaUnreachable };
    // HA refused HA_TOKEN: waiting does not help, so the page says what does
    if (error instanceof HaTokenRejectedError) return { refusal: MESSAGE_ID.haTokenRefused };
    throw error;
  }
}

function removeUserHeaders(request: Request): void {
  for (const name of USER_HEADERS) delete request.headers[name];
}

const STATUS_BY_MESSAGE = {
  [MESSAGE_ID.authRequired]: HttpStatus.UNAUTHORIZED,
  [MESSAGE_ID.authHaUnreachable]: HttpStatus.SERVICE_UNAVAILABLE,
  [MESSAGE_ID.haTokenRefused]: HttpStatus.SERVICE_UNAVAILABLE,
  [MESSAGE_ID.internalError]: HttpStatus.INTERNAL_SERVER_ERROR,
} as const satisfies Partial<Record<MessageId, HttpStatus>>;
type Refusal = keyof typeof STATUS_BY_MESSAGE;

function refuse({ response, message }: { response: Response; message: Refusal }): void {
  const answer: ApiResponse = { message, error: true, data: null };
  response.status(STATUS_BY_MESSAGE[message]).json(answer);
}
