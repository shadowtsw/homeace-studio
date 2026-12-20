import type { RunChange, RunService, RunState } from "./flow-run.model";

export const FLOW_RUN_REPOSITORY = Symbol("FLOW_RUN_REPOSITORY");

export type WatchRunsOptions = {
  entityId: string;
  onChange: (change: RunChange) => void;
};

/** Starts automations and scripts and says what HA does with them. */
export interface FlowRunRepository {
  /** How HA has it right now; null when HA has no state for it (deleted, disabled). */
  findState(entityId: string): Promise<RunState | null>;
  /** What starts it. Looked up beforehand, so nothing comes between watching it and starting it. */
  findService(entityId: string): Promise<RunService>;
  /**
   * Asks HA to start it. Answers the ID of this call when HA is done with it: at once when HA refuses
   * the run, otherwise only **when the run is over**. Null when HA names no ID.
   *
   * @throws HaTimeoutError after 15 s without an answer, so for every longer run.
   */
  start(service: RunService): Promise<string | null>;
  /** Calls `onChange` for every change HA reports from now on. @returns Stops it. */
  watch(options: WatchRunsOptions): () => void;
}
