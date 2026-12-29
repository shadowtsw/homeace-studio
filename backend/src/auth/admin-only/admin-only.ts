import { HttpStatus, Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

import type { ApiResponse } from "../../common/api/api-response";
import { shortId } from "../../common/utils/short-id";
import { LIVE_STREAM_ROUTE } from "../../live/live.constants";
import { MESSAGE_ID } from "../../messages/message-ids";
import { isApiPath, isOneOfRoutes } from "../api-path";
import { tieStream } from "../stream-tie";
import type { AdminCheckService } from "./admin-check.service";
import { ADMIN_TIMING } from "./admin-only.constants";
import { ingressUserId } from "./ingress-user-id";

const STREAM_ROUTES = [LIVE_STREAM_ROUTE];

/** Refused users named in the log; more than these would only fill it. */
const MAX_LOGGED_USERS = 20;

/**
 * Middleware of the app inside HA, right behind ingress-only.ts: HomeAce Studio opens for Home
 * Assistant administrators only. Everything of the API needs one, the live stream too; an open
 * stream ends within a minute after the right is gone (stream-tie.ts).
 *
 * The UI's files stay open: they hold nothing of the home, and the page needs them to say in five
 * languages why it does not open.
 *
 * - no user named, or no active administrator → 403 ADMIN_ONLY
 * - HA does not say → 503 ADMIN_CHECK_WAITING, the page asks again by itself
 */
export function createAdminOnly(
  admins: Pick<AdminCheckService, "check" | "dueInMs">,
  logger = new Logger("AdminOnly"),
): (request: Request, response: Response, next: NextFunction) => void {
  const loggedUsers = new Set<string>();

  function logRefusal(userId: string | null): void {
    const user = userId === null ? "a request without a user" : `user ${shortId(userId)}`;
    if (loggedUsers.has(user) || loggedUsers.size >= MAX_LOGGED_USERS) return;
    loggedUsers.add(user);
    logger.warn(`Refused ${user}: HomeAce Studio opens for administrators only`);
  }

  return (request, response, next) => {
    const { path } = request;
    if (!isApiPath(path)) {
      next();
      return;
    }

    const userId = ingressUserId(request);
    if (userId === null) {
      logRefusal(null);
      refuse(response, REFUSAL.notAdmin);
      return;
    }

    void admins.check(userId).then(
      (verdict) => {
        if (verdict !== "admin") {
          if (verdict === "notAdmin") logRefusal(userId);
          refuse(response, REFUSAL[verdict]);
          return;
        }
        if (isOneOfRoutes({ path, routes: STREAM_ROUTES })) {
          tieStream({
            response,
            dueInMs: () => admins.dueInMs(),
            atMostMs: ADMIN_TIMING.rememberMs,
            mayStillRead: async () => (await admins.check(userId)) === "admin",
          });
        }
        next();
      },
      () => refuse(response, REFUSAL.unknown),
    );
  };
}

const REFUSAL = {
  notAdmin: { status: HttpStatus.FORBIDDEN, message: MESSAGE_ID.adminOnly },
  unknown: { status: HttpStatus.SERVICE_UNAVAILABLE, message: MESSAGE_ID.adminCheckWaiting },
} as const;

function refuse(
  response: Response,
  { status, message }: (typeof REFUSAL)[keyof typeof REFUSAL],
): void {
  const answer: ApiResponse = { message, error: true, data: null };
  response.status(status).json(answer);
}
