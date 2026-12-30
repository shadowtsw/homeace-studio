// Copied from core/flow/waitBranches.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * The two lists of steps a wait (`wait_for_trigger`, `wait_template`) can hold since HA 2027.1. HA
 * takes them only with a `timeout` and without `continue_on_timeout: false`.
 */
export const WAIT_BRANCH = {
  /** Runs when what the wait is for came. */
  complete: "on_complete",
  /** Runs when the time ran out. */
  timeout: "on_timeout",
} as const;
export type WaitBranch = (typeof WAIT_BRANCH)[keyof typeof WAIT_BRANCH];

/** Both, in the order they are shown. */
export const WAIT_BRANCHES: readonly WaitBranch[] = [WAIT_BRANCH.complete, WAIT_BRANCH.timeout];
