import type { Response } from "express";

import { AUTH_TIMING } from "./auth.constants";
import type { AuthService } from "./auth.service";
import type { AuthSession } from "./session-store";
import { timerWaitMs } from "./timer-wait";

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

  let timer: NodeJS.Timeout | undefined;
  let isStopped = false;
  const close = (): void => {
    stop();
    response.destroy();
  };
  const stopWatching = auth.watchEnd({ sessionId: session.id, onEnd: close });

  function waitForRecheck(): void {
    if (isStopped) return;
    const dueInMs = auth.recheckDueInMs(session.id);
    if (dueInMs === null) {
      close();
      return;
    }
    timer = setTimeout(check, timerWaitMs({ dueInMs, atMostMs: AUTH_TIMING.recheckMs }));
    timer.unref();
  }

  function check(): void {
    auth.findSession({ id: session.id, key: session.key }).then(
      (stillThere) => {
        if (stillThere) waitForRecheck();
        else close();
      },
      // HA cannot confirm the login: no way in then (decision 01.12.), for a stream neither
      close,
    );
  }

  function stop(): void {
    isStopped = true;
    clearTimeout(timer);
    stopWatching();
  }
  response.once("close", stop);
  waitForRecheck();
}
