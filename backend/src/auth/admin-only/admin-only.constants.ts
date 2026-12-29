const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;

export const ADMIN_TIMING = {
  /** HA's list counts this long; then HA is asked again (one question for all users together). */
  rememberMs: MINUTE_MS,
  /**
   * While HA does not answer, somebody it named an administrator this short a time ago stays let in.
   * Long enough for a restart or an update of HA, during which HomeAce shows its own notes about HA
   * being away; short enough that a right taken away just before does not outlive a long outage.
   */
  rememberWhileAwayMs: 15 * MINUTE_MS,
  /**
   * A request waits this long for HA's answer. Below the 10 seconds the page gives its first question
   * (SESSION_CHECK_MS in the frontend), so it can say that HA does not answer.
   */
  answerWithinMs: 5 * SECOND_MS,
  /** After no answer HA is asked again only after this time, so requests do not queue up on it. */
  askAgainMs: 5 * SECOND_MS,
} as const;

/** The name of the switch in the app's configuration in HA (homeace-studio/config.yaml). */
export const ADMIN_ONLY_OPTION = "admin_only";

/** Whether HomeAce opens for administrators only (true for the real app inside HA). */
export const ADMIN_ONLY = Symbol("ADMIN_ONLY");

/** Milliseconds that only ever go forward; injected so tests need no real time. */
export const ADMIN_CLOCK = Symbol("ADMIN_CLOCK");
export type AdminClock = { now: () => number };
