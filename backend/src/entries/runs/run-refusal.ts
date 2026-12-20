import { RUN_MODE, type RunChange, type RunState } from "./flow-run.model";

/**
 * Whether HA takes no further run now (`Script.async_run` in HA's helpers/script.py): `single` while
 * one runs, `queued` and `parallel` at their limit. `restart` and unknown modes take every one.
 */
export function isFull({ mode, running, max }: RunState): boolean {
  if (mode === RUN_MODE.single) return running > 0;
  const hasLimit = mode === RUN_MODE.queued || mode === RUN_MODE.parallel;

  return hasLimit && max !== null && running >= max;
}

/** Whether one of these changes is the start of the run our own call asked for. */
export function hasOwnStart({
  callId,
  changes,
}: {
  callId: string;
  changes: RunChange[];
}): boolean {
  return changes.some((change) => change.isStart && change.causedBy.includes(callId));
}

/**
 * Whether HA refused a start it has answered, when none of the starts it reported was ours
 * ({@link hasOwnStart}). HA does not say so itself: the answer looks the same as after a run. Sure only
 * when HA had no room for another run and no start is missing in what it reported (the events can be
 * off for a moment after the connection dropped).
 *
 * @param latest - How HA had it when it answered: the last change it reported, or the state before.
 * @param after - How HA has it when asked once more.
 */
export function isRefused({ latest, after }: { latest: RunState; after: RunState }): boolean {
  return isFull(latest) && latest.lastTriggered === after.lastTriggered;
}
