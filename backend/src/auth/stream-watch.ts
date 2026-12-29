import type { Response } from "express";

import { AUTH_TIMING } from "./auth.constants";
import type { AuthService } from "./auth.service";
import type { AuthSession } from "./session-store";
import { tieStream } from "./stream-tie";

/**
 * Ties an open live stream to its session (Session 260 F2). Checked once when it opens, it would
 * otherwise keep sending HA's states after logging out, after the admin right was taken away or
 * after its 7 days. It closes when the session ends, and when its own check finds the session gone
 * or HA cannot confirm it. The page opens the stream again and then hears 401 or 503 like any other
 * request.
 *
 * The check comes when the session's recheck at HA is due (`AUTH_TIMING.recheckMs` after the last
 * one, whoever asked), not on a beat of its own since the stream opened: after the admin right
 * is taken away the states stop within 5 minutes, not 10 (Session 263 G3). HA is asked no more often
 * than before: once per due recheck and session, shared with every other request of that session.
 */
export function watchStream({
  auth,
  response,
  session,
}: {
  auth: AuthService;
  response: Response;
  session: Pick<AuthSession, "id" | "key">;
}): void {
  tieStream({
    response,
    dueInMs: () => auth.recheckDueInMs(session.id),
    atMostMs: AUTH_TIMING.recheckMs,
    // HA cannot confirm the login: no way in then (decision 01.12.), for a stream neither
    mayStillRead: async () =>
      (await auth.findSession({ id: session.id, key: session.key })) !== null,
    watchEnd: (onEnd) => auth.watchEnd({ sessionId: session.id, onEnd }),
  });
}
