// Copied from core/helpers/helperValueCheck.ts by scripts/sync-core.mjs. Edit it there and run the script.
// The one check of a new value for a helper ("Wert", 0.18), against what HA has now. The backend runs
// it before every call; the form runs the same one to say why "Setzen" does not work yet.

import { isPlainName } from "../entries/plainName";
import { isRecord } from "../blueprints/import/tree";
import {
  HELPER_VALUE_COMMAND,
  TIMER_STATE,
  type AvailableHelperValue,
  type CounterHelperValue,
  type DatetimeHelperValue,
  type HelperValueCommand,
  type SelectHelperValue,
  type TextHelperValue,
  type TimerHelperValue,
  type TimerState,
  type ValueHelperKind,
} from "./helperValue";

export const HELPER_VALUE_PROBLEM = {
  /** Not a finite number (a counter: not a whole one). */
  number: "number",
  belowMin: "belowMin",
  aboveMax: "aboveMax",
  /** A counter only takes multiples of its step (a number between two steps is fine). */
  offStep: "offStep",
  /** Not a text, or one with a control character or half a character pair. */
  text: "text",
  tooShort: "tooShort",
  tooLong: "tooLong",
  /** Not one of the helper's options. */
  option: "option",
  /** No day there is, from year 1 on. */
  date: "date",
  /** No time of day. */
  time: "time",
  /** Neither or something else than the parts this helper has. */
  dateParts: "dateParts",
  /** Not HH:MM:SS, or no length at all. */
  duration: "duration",
  /** A command without a value got one. */
  unexpected: "unexpected",
  /** The counter stands at its limit. */
  atMin: "atMin",
  atMax: "atMax",
  /** The timer's state does not allow it: pausing one that does not run. */
  timerState: "timerState",
} as const;

export type HelperValueProblemCode =
  (typeof HELPER_VALUE_PROBLEM)[keyof typeof HELPER_VALUE_PROBLEM];

export type HelperValueProblem = {
  code: HelperValueProblemCode;
  /** The limit that was passed: a number's or counter's, a text's length, or a counter's step. */
  limit?: number;
};

/** Problems of the helper's state, not of what was typed: the same request can work later. */
const STATE_PROBLEMS: ReadonlySet<HelperValueProblemCode> = new Set([
  HELPER_VALUE_PROBLEM.atMin,
  HELPER_VALUE_PROBLEM.atMax,
  HELPER_VALUE_PROBLEM.timerState,
]);

export const isStateProblem = ({ code }: HelperValueProblem): boolean => STATE_PROBLEMS.has(code);

/** A checked value, built anew: only what HA is meant to get. */
export type CheckedHelperInput = string | number | { date?: string; time?: string } | null;

export type HelperValueCheck =
  { isOk: true; input: CheckedHelperInput } | { isOk: false; problem: HelperValueProblem };

/** HA's longest state, so also the longest text a helper takes. */
export const HELPER_TEXT_MAX_LENGTH = 255;

const { set, increment, decrement, reset, start, pause, cancel, finish } = HELPER_VALUE_COMMAND;

/** What can be done with each kind; everything else is refused before HA is asked. */
export const COMMANDS_BY_KIND: Record<ValueHelperKind, readonly HelperValueCommand[]> = {
  input_number: [set],
  input_text: [set],
  input_select: [set],
  input_datetime: [set],
  counter: [set, increment, decrement, reset],
  timer: [start, pause, cancel, finish],
};

/** What a timer does in each state; HA ignores the rest without a word. */
const TIMER_COMMANDS: Record<TimerState, readonly HelperValueCommand[]> = {
  [TIMER_STATE.idle]: [start],
  [TIMER_STATE.active]: [start, pause, cancel, finish],
  [TIMER_STATE.paused]: [start, cancel, finish],
};

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const TIME_WITHOUT_SECONDS_LENGTH = 5;
/** Like the duration in a timer's settings. */
const DURATION = /^\d{1,2}:[0-5]\d:[0-5]\d$/;
const NO_DURATION = /^[0:]+$/;

export const canHelperValueCommand = ({
  kind,
  command,
}: {
  kind: ValueHelperKind;
  command: HelperValueCommand;
}): boolean => COMMANDS_BY_KIND[kind].includes(command);

export type CheckHelperValueOptions = {
  /** The helper as HA has it now. */
  current: AvailableHelperValue;
  command: HelperValueCommand;
  /** What came from outside, whatever it is. */
  value?: unknown;
};

/**
 * Whether HA would take this for the helper as it is now. A number between two steps passes (HA
 * takes it, too), and a text's pattern is not looked at: it is a foreign regular expression that
 * could hold up whoever runs it.
 *
 * @param command - One of the kind's own (`canHelperValueCommand`).
 * @returns The value built anew for HA, or the first problem.
 */
export function checkHelperValue({
  current,
  command,
  value,
}: CheckHelperValueOptions): HelperValueCheck {
  if (current.kind === "timer") return checkTimer({ current, command, value });
  if (current.kind === "counter" && command !== set) {
    return checkCounting({ current, command, value });
  }

  switch (current.kind) {
    case "input_number":
      return checkNumber({ current, value });
    case "input_text":
      return checkText({ current, value });
    case "input_select":
      return checkOption({ current, value });
    case "input_datetime":
      return checkDatetime({ current, value });
    case "counter":
      return checkCount({ current, value });
  }
}

const taken = (input: CheckedHelperInput): HelperValueCheck => ({ isOk: true, input });

function refused(code: HelperValueProblemCode, limit?: number): HelperValueCheck {
  return { isOk: false, problem: { code, ...(limit === undefined ? {} : { limit }) } };
}

type CheckOptions<T> = { current: T; value: unknown };

function checkNumber({
  current: { min, max },
  value,
}: CheckOptions<Pick<CounterHelperValue, "min" | "max">>): HelperValueCheck {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return refused(HELPER_VALUE_PROBLEM.number);
  }
  if (min !== null && value < min) return refused(HELPER_VALUE_PROBLEM.belowMin, min);
  if (max !== null && value > max) return refused(HELPER_VALUE_PROBLEM.aboveMax, max);

  return taken(value);
}

/** HA sets a counter to whole multiples of its step only, whatever its start value is. */
function checkCount({ current, value }: CheckOptions<CounterHelperValue>): HelperValueCheck {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    return refused(HELPER_VALUE_PROBLEM.number);
  }
  const inLimits = checkNumber({ current, value });

  return inLimits.isOk && value % current.step !== 0
    ? refused(HELPER_VALUE_PROBLEM.offStep, current.step)
    : inLimits;
}

function checkText({ current, value }: CheckOptions<TextHelperValue>): HelperValueCheck {
  if (typeof value !== "string" || !isPlainName(value)) return refused(HELPER_VALUE_PROBLEM.text);

  const max = Math.min(current.max, HELPER_TEXT_MAX_LENGTH);
  // HA counts characters, not halves of character pairs: an emoji is one
  const length = [...value].length;
  if (length < current.min) return refused(HELPER_VALUE_PROBLEM.tooShort, current.min);
  if (length > max) return refused(HELPER_VALUE_PROBLEM.tooLong, max);

  return taken(value);
}

function checkOption({ current, value }: CheckOptions<SelectHelperValue>): HelperValueCheck {
  const option = current.options.find((known) => known === value);

  return option === undefined ? refused(HELPER_VALUE_PROBLEM.option) : taken(option);
}

function checkDatetime({ current, value }: CheckOptions<DatetimeHelperValue>): HelperValueCheck {
  if (!isRecord(value)) return refused(HELPER_VALUE_PROBLEM.dateParts);

  const { date, time, ...others } = value;
  const hasNeither = date === undefined && time === undefined;
  const hasForeign =
    Object.keys(others).length > 0 ||
    (date !== undefined && !current.hasDate) ||
    (time !== undefined && !current.hasTime);
  if (hasNeither || hasForeign) return refused(HELPER_VALUE_PROBLEM.dateParts);

  if (date !== undefined && !isRealDate(date)) return refused(HELPER_VALUE_PROBLEM.date);
  if (time !== undefined && !isTimeOfDay(time)) return refused(HELPER_VALUE_PROBLEM.time);

  return taken({
    ...(date === undefined ? {} : { date }),
    ...(time === undefined ? {} : { time: withSeconds(time) }),
  });
}

function isRealDate(value: unknown): value is string {
  const parts = typeof value === "string" ? DATE.exec(value) : null;
  if (!parts) return false;

  const [year = 0, month = 0, day = 0] = parts.slice(1).map(Number);
  const date = new Date(0);
  // Not Date.UTC: it takes the years 0 to 99 for 1900 to 1999
  date.setUTCFullYear(year, month - 1, day);

  return year > 0 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const isTimeOfDay = (value: unknown): value is string =>
  typeof value === "string" && TIME.test(value);

/** A browser's time field leaves out seconds that are zero. */
function withSeconds(time: string): string {
  return time.length === TIME_WITHOUT_SECONDS_LENGTH ? `${time}:00` : time;
}

type CommandOptions<T> = CheckOptions<T> & { command: HelperValueCommand };

/** "+", "−" and back to the start value. */
function checkCounting({
  current: { now, min, max },
  command,
  value,
}: CommandOptions<CounterHelperValue>): HelperValueCheck {
  if (value !== undefined) return refused(HELPER_VALUE_PROBLEM.unexpected);

  if (command === increment && max !== null && now !== null && now >= max) {
    return refused(HELPER_VALUE_PROBLEM.atMax, max);
  }
  if (command === decrement && min !== null && now !== null && now <= min) {
    return refused(HELPER_VALUE_PROBLEM.atMin, min);
  }

  return taken(null);
}

function checkTimer({
  current,
  command,
  value,
}: CommandOptions<TimerHelperValue>): HelperValueCheck {
  const canDo = TIMER_COMMANDS[current.now ?? TIMER_STATE.idle].includes(command);
  if (!canDo) return refused(HELPER_VALUE_PROBLEM.timerState);
  if (value === undefined) return taken(null);
  if (command !== start) return refused(HELPER_VALUE_PROBLEM.unexpected);

  const isDuration = typeof value === "string" && DURATION.test(value) && !NO_DURATION.test(value);

  return isDuration ? taken(value) : refused(HELPER_VALUE_PROBLEM.duration);
}
