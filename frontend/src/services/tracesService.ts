import { apiFetch, apiSend } from "./api";
import { sameEntryHeader } from "./registryIds";

/** How a run ended (backend: traces.model.ts). */
export type RunResult =
  | "finished"
  | "conditionsFailed"
  | "error"
  | "running"
  | "cancelled"
  | "ignored"
  | "stopped"
  | "unknown";

/**
 * One step HA recorded; `path` like "action/1/then/0", `result` what the page reads of HA's. With
 * `isStateHidden: true` in it, the condition compared the value of a password helper.
 */
export type RunStep = {
  path: string;
  at: string;
  result: Record<string, unknown> | null;
  error: string | null;
  /** A part of `error` was left out: it may hold the value of a password helper. */
  isErrorHidden?: true;
};

export type RunStart = {
  triggerIndex: number | null;
  entityId: string | null;
  from: string | null;
  to: string | null;
  /** The value of a password helper stays hidden: `from` and `to` are null then. */
  isStateHidden?: true;
  description: string | null;
  by: "trigger" | "user" | "flow" | "unknown";
};

/**
 * Whether a run ran the flow as it is now (backend: traces.model.ts). `older`: the flow changed
 * since (edited, a new blueprint version, another value); `unknown`: HA did not say.
 */
export type RunConfig = "current" | "older" | "unknown";

export type Run = {
  runId: string;
  startedAt: string;
  finishedAt: string | null;
  result: RunResult;
  lastStep: string | null;
  error: string | null;
  /** As in `RunStep`. */
  isErrorHidden?: true;
  start: RunStart;
  configAtRun: RunConfig;
  steps: RunStep[];
};

export type RunHistory = {
  entityId: string;
  storedTraces: number;
  /**
   * Today's config the runs were compared with (`configAtRun`); null for anything but an automation
   * or script. A run goes onto the blocks only while the flow tab shows this one (`runFit.ts`).
   */
  todaysConfig: Record<string, unknown> | null;
  runs: Run[];
};

export type KeepRunsOptions = {
  entityId: string;
  count: number;
};

/** Writes `trace.stored_traces` into the flow's config; HA keeps that many runs from now on. */
export async function keepRuns({ entityId, count }: KeepRunsOptions): Promise<void> {
  await apiSend<{ storedTraces: number }>({
    method: "PUT",
    path: `/traces/${encodeURIComponent(entityId)}/stored`,
    body: {
      count,
    },
    headers: sameEntryHeader({ entityId }),
  });
}

export function fetchRunHistory(entityId: string): Promise<RunHistory> {
  return apiFetch<RunHistory>({ path: `/traces/${encodeURIComponent(entityId)}` });
}
