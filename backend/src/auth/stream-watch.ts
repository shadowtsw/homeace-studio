import type { Response } from "express";

import { AUTH_TIMING } from "./auth.constants";
import type { AuthService } from "./auth.service";
import type { AuthSession } from "./session-store";

/**
 * Ties an open live stream to its session (Session 260 F2). Checked once when it opens, it would
 * otherwise keep sending HA's states after logging out, after the admin right was taken away or
 * after idling out. It closes when the session ends, and when a check every
 * {@link AUTH_TIMING.recheckMs} finds the session gone or HA cannot confirm it. The page opens the
 * stream again and then hears 401 or 503 like any other request.
 *
 * Closing destroys the connection: the stream's own teardown runs on its "close", and the browser
 * reads the end at once (an ended answer on a kept-alive connection would leave both waiting).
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
  // The browser left while the session was being checked: nothing to watch
  if (response.destroyed) return;

  const close = (): void => {
    stop();
    response.destroy();
  };
  const stopWatching = auth.watchEnd({ sessionId: session.id, onEnd: close });
  const timer = setInterval(() => {
    auth.confirmSession({ id: session.id, key: session.key }).then(
      (stillThere) => {
        if (!stillThere) close();
      },
      // HA cannot confirm the login: no way in then (decision 01.12.), for a stream neither
      close,
    );
  }, AUTH_TIMING.recheckMs);
  timer.unref();

  function stop(): void {
    clearInterval(timer);
    stopWatching();
  }
  response.once("close", stop);
}
