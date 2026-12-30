/** How a run ended, from HA's `script_execution` (and `state` while it runs). */
export const RUN_RESULT = {
  finished: "finished",
  /** A condition was not met; the actions did not run. */
  conditionsFailed: "conditionsFailed",
  error: "error",
  running: "running",
  /** Stopped from outside, e.g. restarted by a new trigger (mode "restart") or switched off. */
  cancelled: "cancelled",
  /** Not started because it was already running (mode "single", or too many runs). */
  ignored: "ignored",
  /** Ended by a "stop" action. */
  stopped: "stopped",
  unknown: "unknown",
} as const;

export type RunResult = (typeof RUN_RESULT)[keyof typeof RUN_RESULT];

/**
 * Whether a run ran the flow as it is now (0.17.3): only then do HA's paths name today's blocks.
 * `older`: the flow changed since (edited, a new blueprint version, another value); `unknown`: HA
 * sent no config with the run, or HomeAce has none of today's. See run-config.ts.
 */
export const RUN_CONFIG = {
  current: "current",
  older: "older",
  unknown: "unknown",
} as const;

export type RunConfig = (typeof RUN_CONFIG)[keyof typeof RUN_CONFIG];

/**
 * What HA noted at a step, the fields the page reads and no others (`shownStepResult`): HA's names
 * and values. HA keeps more, e.g. the data of a service call and the states of a trigger.
 */
export type RunStepResult = {
  /** A condition: whether it was met. */
  result?: boolean;
  /** "Wenn/Dann" and "Auswählen": the branch HA took. */
  choice?: string | number;
  /** A delay, in seconds. */
  delay?: number;
  /** "Warten bis": the trigger that came, by HA's count. */
  wait?: Record<string, unknown>;
  /** What a condition found, and what it wanted. */
  state?: unknown;
  wanted_state?: unknown;
  wanted_state_above?: unknown;
  wanted_state_below?: unknown;
  /** The value of a password helper was compared: `state` is empty, nothing says what was wanted. */
  isStateHidden?: true;
};

/** One recorded step. `path` is HA's, e.g. "action/1/then/0". */
export type RunStep = {
  path: string;
  at: string;
  result: RunStepResult | null;
  error: string | null;
  /** A part of `error` was left out: it may hold the value of a password helper. */
  isErrorHidden?: true;
};

/** What started a run: for automations the trigger, for scripts who called it. */
export type RunStart = {
  /** Index of the trigger that fired; null for scripts and manual runs. */
  triggerIndex: number | null;
  entityId: string | null;
  from: string | null;
  to: string | null;
  /** The value of a password helper started it: `from` and `to` are left out. */
  isStateHidden?: true;
  /** HA's own English text, e.g. "state of binary_sensor.terrace_motion". */
  description: string | null;
  /** "user": someone pressed run; "flow": an automation or script started it. */
  by: "trigger" | "user" | "flow" | "unknown";
};

export type Run = {
  runId: string;
  startedAt: string;
  /** null while running. */
  finishedAt: string | null;
  result: RunResult;
  /** HA path of the last step reached. */
  lastStep: string | null;
  error: string | null;
  /** As in `RunStep`. */
  isErrorHidden?: true;
  start: RunStart;
  /** Ran the flow as it is now; marks on today's blocks only for `current`. */
  configAtRun: RunConfig;
  /** In the order they happened. */
  steps: RunStep[];
};

export type RunHistory = {
  entityId: string;
  /** How many runs HA keeps (config `trace.stored_traces`, default 5). */
  storedTraces: number;
  /**
   * Today's config the runs were compared with (`configAtRun`), as the flow tab reads it; null for
   * anything but an automation or script. The UI puts a run on the blocks only while it shows this
   * one: right after a save or a change in HA it may show a newer one for a moment.
   */
  todaysConfig: Record<string, unknown> | null;
  /** Newest first. */
  runs: Run[];
};
