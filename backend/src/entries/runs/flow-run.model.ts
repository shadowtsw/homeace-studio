/** How HA takes a start while the automation or script is already running (its `mode`). */
export const RUN_MODE = {
  single: "single",
  restart: "restart",
  queued: "queued",
  parallel: "parallel",
} as const;

/** What HA's state says about the runs of an automation or script. */
export type RunState = {
  mode: string | null;
  /** Runs in progress, the waiting ones of `queued` included. */
  running: number;
  /** The limit of `queued` and `parallel`; null for the other modes. */
  max: number | null;
  /** Start of the latest run. HA sets it anew for every run it accepts, and never for a refused one. */
  lastTriggered: string | null;
};

/** One change HA reported for an automation or script. */
export type RunChange = {
  /** Null when it was deleted. */
  state: RunState | null;
  /** A run began: `lastTriggered` is another one than before. */
  isStart: boolean;
  /** IDs of what caused the change; the ID of our own call is among them when it was ours. */
  causedBy: string[];
};
