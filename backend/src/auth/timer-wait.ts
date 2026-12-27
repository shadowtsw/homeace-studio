/** A timer that fires a little early finds nothing due yet and waits again, never in a busy loop. */
const MIN_WAIT_MS = 1_000;

/**
 * How long a timer waits for something due in `dueInMs`: at least a second, and at most as long as
 * it can ever take (`atMostMs`). When the system clock is set back, "due in" grows by that much; from
 * about 25 days on Node turns such a wait into 1 ms, and the timer would run without a pause
 * (Session 269 F5).
 */
export function timerWaitMs({ dueInMs, atMostMs }: { dueInMs: number; atMostMs: number }): number {
  return Math.min(Math.max(dueInMs, MIN_WAIT_MS), atMostMs);
}
