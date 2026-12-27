import { HttpStatus, Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

import type { ApiResponse } from "../common/api/api-response";
import { logError } from "../common/utils/log-text";
import { LIVE_STREAM_ROUTE } from "../live/live.constants";
import { MESSAGE_ID, type MessageId } from "../messages/message-ids";
import { INGRESS_USER_HEADER } from "../preferences/ha-user";
import { isApiPath, isOneOfRoutes } from "./api-path";
import { readCookie } from "./auth-cookies";
import {
  AUTH_PATH,
  AUTH_ROUTE,
  BACKGROUND_HEADER,
  BACKGROUND_MARK,
  SESSION_COOKIE,
  SESSION_KEY_HEADER,
} from "./auth.constants";
import type { AuthService } from "./auth.service";
import { HaLoginUnreachableError } from "./repositories/login.repository";
import type { AuthSession } from "./session-store";
import { watchStream } from "./stream-watch";

/** The login routes, exactly: they check what they need themselves. */
const OPEN_ROUTES = Object.values(AUTH_PATH).map((path) => `${AUTH_ROUTE}/${path}`);
const STREAM_ROUTES = [LIVE_STREAM_ROUTE];
const USER_HEADERS = Object.values(INGRESS_USER_HEADER);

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
export function createSessionGuard(
  auth: AuthService,
  logger = new Logger("SessionGuard"),
): (request: Request, response: Response, next: NextFunction) => void {
  return (request, response, next) => {
    removeUserHeaders(request);
    const { path } = request;
    if (!isApiPath(path) || isOneOfRoutes({ path, routes: OPEN_ROUTES })) {
      next();
      return;
    }

    void checkSession({ auth, request }).then(
      (outcome) => {
        if (typeof outcome === "number") {
          refuse({ response, status: outcome });
          return;
        }
        if (isOneOfRoutes({ path, routes: STREAM_ROUTES })) {
          watchStream({ auth, response, session: outcome });
        }
        next();
      },
      (error: unknown) => {
        logger.error(`Session check failed: ${logError(error)}`);
        refuse({ response, status: HttpStatus.INTERNAL_SERVER_ERROR });
      },
    );
  };
}

/** The session, or the status of the refusal. */
type CheckOutcome = AuthSession | HttpStatus.UNAUTHORIZED | HttpStatus.SERVICE_UNAVAILABLE;

async function checkSession({
  auth,
  request,
}: {
  auth: AuthService;
  request: Request;
}): Promise<CheckOutcome> {
  const id = readCookie({ request, name: SESSION_COOKIE });
  const key = request.header(SESSION_KEY_HEADER);
  if (!id || !key) return HttpStatus.UNAUTHORIZED;

  try {
    // A request nobody asked for (quiet reload, live stream) does not count as use (G4)
    const isBackground = request.header(BACKGROUND_HEADER) === BACKGROUND_MARK;
    const session = isBackground
      ? await auth.confirmSession({ id, key })
      : await auth.findSession({ id, key });
    if (!session) return HttpStatus.UNAUTHORIZED;

    request.headers[INGRESS_USER_HEADER.id] = session.userId;
    request.headers[INGRESS_USER_HEADER.displayName] = session.userName;
    return session;
  } catch (error) {
    // No way in while HA cannot confirm the login (decision 01.12.: no backdoor when HA is away)
    if (error instanceof HaLoginUnreachableError) return HttpStatus.SERVICE_UNAVAILABLE;
    throw error;
  }
}

function removeUserHeaders(request: Request): void {
  for (const name of USER_HEADERS) delete request.headers[name];
}

const MESSAGE_BY_STATUS: Record<number, MessageId> = {
  [HttpStatus.UNAUTHORIZED]: MESSAGE_ID.authRequired,
  [HttpStatus.SERVICE_UNAVAILABLE]: MESSAGE_ID.authHaUnreachable,
  [HttpStatus.INTERNAL_SERVER_ERROR]: MESSAGE_ID.internalError,
};

function refuse({ response, status }: { response: Response; status: number }): void {
  const answer: ApiResponse = { message: MESSAGE_BY_STATUS[status], error: true, data: null };
  response.status(status).json(answer);
}
