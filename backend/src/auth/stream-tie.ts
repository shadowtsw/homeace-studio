import type { Response } from "express";

import { timerWaitMs } from "./timer-wait";

export type StreamTie = {
  response: Response;
  /** In how many ms the right to read is due to be checked again; null: it is gone already. */
  dueInMs: () => number | null;
  /** The longest wait between two checks, whatever `dueInMs` says. */
  atMostMs: number;
  /** Whether the reader may still read; a rejection (HA cannot say) counts as no. */
  mayStillRead: () => Promise<boolean>;
  /** Calls `onEnd` as soon as the right ends by itself; returns how to stop listening. */
  watchEnd?: (onEnd: () => void) => () => void;
};

/**
 * Ties an open live stream to the right to read it. Checked only when it opens, a stream would go on
 * for as long as the page is open. It closes when the right ends, and when a due check finds it gone
 * or HA cannot confirm it. The page opens the stream again and then gets the answer every other
 * request gets.
 *
 * Shared by the login of the container (stream-watch.ts) and by "administrators only" inside HA
 * (admin-only/admin-only.ts).
 *
 * Closing destroys the connection: the stream's own teardown runs on its "close", and the browser
 * reads the end at once (an ended answer on a kept-alive connection would leave both waiting).
 */
export function tieStream({
  response,
  dueInMs,
  atMostMs,
  mayStillRead,
  watchEnd,
}: StreamTie): void {
  // The browser left while its right was being checked: nothing to watch
  if (response.destroyed) return;

  let timer: NodeJS.Timeout | undefined;
  let isStopped = false;
  const close = (): void => {
    stop();
    response.destroy();
  };
  const stopWatching = watchEnd?.(close);

  function waitForCheck(): void {
    if (isStopped) return;
    const wait = dueInMs();
    if (wait === null) {
      close();
      return;
    }
    timer = setTimeout(check, timerWaitMs({ dueInMs: wait, atMostMs }));
    timer.unref();
  }

  function check(): void {
    mayStillRead().then((isAllowed) => {
      if (isAllowed) waitForCheck();
      else close();
    }, close);
  }

  function stop(): void {
    isStopped = true;
    clearTimeout(timer);
    stopWatching?.();
  }
  response.once("close", stop);
  waitForCheck();
}
