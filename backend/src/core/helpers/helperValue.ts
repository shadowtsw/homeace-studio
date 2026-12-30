// Copied from core/helpers/helperValue.ts by scripts/sync-core.mjs. Edit it there and run the script.
// The value of a helper ("Wert", 0.18): which kinds have one HomeAce sets, what can be done with each,
// and what HA's state says about it. The check of an input is in helperValueCheck.ts.

import { isRecord } from "../blueprints/import/tree";
import { isHiddenTextMode } from "./hiddenText";

/** The helpers whose value HomeAce reads and sets. Nothing else, no `light`, no `input_boolean`. */
export const VALUE_HELPER_KINDS = [
  "input_number",
  "input_text",
  "input_select",
  "input_datetime",
  "counter",
  "timer",
] as const;

export type ValueHelperKind = (typeof VALUE_HELPER_KINDS)[number];

export const HELPER_VALUE_COMMAND = {
  set: "set",
  increment: "increment",
  decrement: "decrement",
  reset: "reset",
  /** A timer: starts it, goes on when it is paused; with a value for another duration this once. */
  start: "start",
  pause: "pause",
  cancel: "cancel",
  finish: "finish",
} as const;

export type HelperValueCommand = (typeof HELPER_VALUE_COMMAND)[keyof typeof HELPER_VALUE_COMMAND];

export const HELPER_VALUE_COMMANDS: readonly HelperValueCommand[] =
  Object.values(HELPER_VALUE_COMMAND);

export const TIMER_STATE = { idle: "idle", active: "active", paused: "paused" } as const;

export type TimerState = (typeof TIMER_STATE)[keyof typeof TIMER_STATE];

/** `now` is null while HA knows no value ("unknown"); it can still be set. */
export type NumberHelperValue = {
  kind: "input_number";
  isAvailable: true;
  now: number | null;
  min: number;
  max: number;
  step: number | null;
  unit: string | null;
  /** The value HA goes back to with every restart; null when it keeps the last one. */
  initial: number | null;
};

export type TextHelperValue = {
  kind: "input_text";
  isAvailable: true;
  now: string | null;
  min: number;
  max: number;
  /** A regular expression from HA. Never run it in the backend. */
  pattern: string | null;
  /** Shown as a password (`isHiddenTextMode`). */
  isSecret: boolean;
};

export type SelectHelperValue = {
  kind: "input_select";
  isAvailable: true;
  now: string | null;
  options: string[];
};

export type DatetimeHelperValue = {
  kind: "input_datetime";
  isAvailable: true;
  hasDate: boolean;
  hasTime: boolean;
  /** "2026-12-29"; null without a date. */
  date: string | null;
  /** "07:30:00"; null without a time. */
  time: string | null;
};

export type CounterHelperValue = {
  kind: "counter";
  isAvailable: true;
  now: number | null;
  /** Where "reset" goes. */
  initial: number | null;
  step: number;
  min: number | null;
  max: number | null;
};

export type TimerHelperValue = {
  kind: "timer";
  isAvailable: true;
  now: TimerState | null;
  /**
   * HA's text of the duration, "0:05:00": the one it is set up with, or, until it is over, the one it
   * was started with.
   */
  duration: string;
};

/** Every kind while HA has no readable state of it: disabled, "unavailable", HA starting. */
export type UnavailableHelperValue = { kind: ValueHelperKind; isAvailable: false };

export type AvailableHelperValue =
  | NumberHelperValue
  | TextHelperValue
  | SelectHelperValue
  | DatetimeHelperValue
  | CounterHelperValue
  | TimerHelperValue;

export type HelperValue = AvailableHelperValue | UnavailableHelperValue;

const DOMAIN_SEPARATOR = ".";
const STATE_UNKNOWN = "unknown";
const DATE_AT_START = /^\d{4}-\d{2}-\d{2}/;
const TIME_AT_END = /\d{2}:\d{2}:\d{2}$/;

/**
 * The kind of a helper whose value HomeAce sets, from its entity ID.
 *
 * @example valueHelperKindOf("counter.visitors") // "counter"
 * @example valueHelperKindOf("light.kitchen") // null
 */
export function valueHelperKindOf(entityId: string): ValueHelperKind | null {
  const domain = entityId.slice(0, Math.max(entityId.indexOf(DOMAIN_SEPARATOR), 0));

  return VALUE_HELPER_KINDS.find((kind) => kind === domain) ?? null;
}

export type ReadHelperValueOptions = {
  kind: ValueHelperKind;
  /** HA's state object as it came, or null when HA has none. */
  state: { state: string; attributes: unknown } | null;
};

/**
 * What HA's state says about a helper's value: a fresh object of known fields only. HA drops the
 * attributes of an entity that is not available, so one without the limits of its kind is that,
 * whatever its state reads (a text may well be the word "unavailable").
 */
export function readHelperValue({ kind, state }: ReadHelperValueOptions): HelperValue {
  const attributes = isRecord(state?.attributes) ? state.attributes : {};
  const value = state ? READERS[kind]({ state: state.state, attributes }) : null;

  return value ?? { kind, isAvailable: false };
}

type ReaderOptions = { state: string; attributes: Record<string, unknown> };
type Reader = (options: ReaderOptions) => AvailableHelperValue | null;

const READERS: Record<ValueHelperKind, Reader> = {
  input_number: readNumberHelper,
  input_text: readTextHelper,
  input_select: readSelectHelper,
  input_datetime: readDatetimeHelper,
  counter: readCounter,
  timer: readTimer,
};

function readNumberHelper({ state, attributes }: ReaderOptions): NumberHelperValue | null {
  const min = numberOrNull(attributes.min);
  const max = numberOrNull(attributes.max);
  if (min === null || max === null) return null;

  return {
    kind: "input_number",
    isAvailable: true,
    now: numberOfState(state),
    min,
    max,
    step: numberOrNull(attributes.step),
    unit: textOrNull(attributes.unit_of_measurement),
    initial: numberOrNull(attributes.initial),
  };
}

function readTextHelper({ state, attributes }: ReaderOptions): TextHelperValue | null {
  const min = numberOrNull(attributes.min);
  const max = numberOrNull(attributes.max);
  if (min === null || max === null) return null;

  return {
    kind: "input_text",
    isAvailable: true,
    now: knownState(state),
    min,
    max,
    pattern: textOrNull(attributes.pattern),
    isSecret: isHiddenTextMode(attributes.mode),
  };
}

function readSelectHelper({ state, attributes }: ReaderOptions): SelectHelperValue | null {
  const { options } = attributes;
  if (!Array.isArray(options)) return null;

  return {
    kind: "input_select",
    isAvailable: true,
    now: knownState(state),
    options: options.filter((option) => typeof option === "string"),
  };
}

function readDatetimeHelper({ state, attributes }: ReaderOptions): DatetimeHelperValue | null {
  const { has_date: hasDate, has_time: hasTime } = attributes;
  if (typeof hasDate !== "boolean" || typeof hasTime !== "boolean") return null;

  return {
    kind: "input_datetime",
    isAvailable: true,
    hasDate,
    hasTime,
    date: hasDate ? (DATE_AT_START.exec(state)?.[0] ?? null) : null,
    time: hasTime ? (TIME_AT_END.exec(state)?.[0] ?? null) : null,
  };
}

function readCounter({ state, attributes }: ReaderOptions): CounterHelperValue | null {
  const step = numberOrNull(attributes.step);
  if (step === null) return null;

  return {
    kind: "counter",
    isAvailable: true,
    now: numberOfState(state),
    initial: numberOrNull(attributes.initial),
    step,
    min: numberOrNull(attributes.minimum),
    max: numberOrNull(attributes.maximum),
  };
}

function readTimer({ state, attributes }: ReaderOptions): TimerHelperValue | null {
  const duration = textOrNull(attributes.duration);
  if (duration === null) return null;

  return {
    kind: "timer",
    isAvailable: true,
    now: Object.values(TIMER_STATE).find((known) => known === state) ?? null,
    duration,
  };
}

function knownState(state: string): string | null {
  return state === STATE_UNKNOWN ? null : state;
}

function numberOfState(state: string): number | null {
  return state.trim() === "" ? null : numberOrNull(Number(state));
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
