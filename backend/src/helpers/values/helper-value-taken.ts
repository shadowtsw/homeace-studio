import {
  HELPER_VALUE_COMMAND,
  readHelperValue,
  TIMER_STATE,
  type HelperValue,
  type HelperValueCommand,
  type TimerState,
  type ValueHelperKind,
} from "../../core/helpers/helperValue";
import type { CheckedHelperInput } from "../../core/helpers/helperValueCheck";
import type { HelperState } from "./helper-values.repository";

/** HA writes 0.1 + 0.2 as "0.3": numbers this close (relative) are the same value. */
const SAME_NUMBER_WITHIN = 1e-9;

/** The state each command leaves a timer in. */
const TIMER_STATE_AFTER: Partial<Record<HelperValueCommand, TimerState>> = {
  start: TIMER_STATE.active,
  pause: TIMER_STATE.paused,
  cancel: TIMER_STATE.idle,
  finish: TIMER_STATE.idle,
};

export type HelperValueTakenOptions = {
  kind: ValueHelperKind;
  command: HelperValueCommand;
  input: CheckedHelperInput;
  before: HelperState;
  after: HelperState | null;
};

/**
 * Whether HA took a call it did not refuse: the helper has the wanted value now, or its state moved
 * at all. The second half is for an automation that reacts at once and sets the helper to something
 * else, which is no refusal.
 */
export function isHelperValueTaken({
  kind,
  command,
  input,
  before,
  after,
}: HelperValueTakenOptions): boolean {
  if (after === null) return false;
  if (after.state !== before.state || after.lastChanged !== before.lastChanged) return true;
  // The counter may stand at its start value already
  if (command === HELPER_VALUE_COMMAND.reset) return true;

  return hasValue({ value: readHelperValue({ kind, state: after }), command, input, after });
}

function hasValue({
  value,
  command,
  input,
  after,
}: {
  value: HelperValue;
  command: HelperValueCommand;
  input: CheckedHelperInput;
  after: HelperState;
}): boolean {
  if (!value.isAvailable) return false;
  if (value.kind === "timer") return value.now === TIMER_STATE_AFTER[command];
  if (command !== HELPER_VALUE_COMMAND.set) return false;
  if (value.kind === "input_datetime") return hasParts({ value, input });
  if (value.kind === "input_number" || value.kind === "counter") {
    return value.now !== null && isSameNumber({ now: value.now, wanted: input });
  }

  // Not `now`: a text may be the word "unknown", which reads as no value
  return after.state === input;
}

function hasParts({
  value: { date, time },
  input,
}: {
  value: { date: string | null; time: string | null };
  input: CheckedHelperInput;
}): boolean {
  if (input === null || typeof input !== "object") return false;

  return (input.date ?? date) === date && (input.time ?? time) === time;
}

function isSameNumber({ now, wanted }: { now: number; wanted: CheckedHelperInput }): boolean {
  if (typeof wanted !== "number") return false;

  return Math.abs(now - wanted) <= SAME_NUMBER_WITHIN * Math.max(1, Math.abs(wanted));
}
