import type { DurationKind } from "@/types/editor";
import { asRecord } from "@/utils/record";

/** How long each part of a duration is, in milliseconds. */
export const MS = {
  days: 86_400_000,
  hours: 3_600_000,
  minutes: 60_000,
  seconds: 1000,
  milliseconds: 1,
};

/** The parts HA accepts, by name; a Map, so a part called "constructor" is none of them. */
const FACTORS = new Map<string, number>(Object.entries(MS));

/** HA's text form: "HH:MM", "HH:MM:SS" or "HH:MM:SS.F", with an optional sign. */
const TEXT_DURATION = /^([+-]?)(\d+):(\d+)(?::(\d+(?:\.\d+)?))?$/;

/** What a new duration in text form looks like. */
const EMPTY_CLOCK = "00:00:00";

type DurationParts = {
  days?: number;
  hours?: number;
  minutes?: number;
  seconds?: number;
  milliseconds?: number;
};

/**
 * How HA's duration selector asks for its value: whether it may be negative, and whether in days or
 * milliseconds too.
 *
 * @example durationKind({ mode: "offset", enable_day: true }) // { sign: "offset", hasDays: true }
 */
export function durationKind(options: Record<string, unknown>): DurationKind {
  const kind: DurationKind = {};

  if (options.mode === "signed" || options.allow_negative === true) kind.sign = "signed";
  if (options.mode === "offset") kind.sign = "offset";
  if (options.enable_day === true) kind.hasDays = true;
  if (options.enable_millisecond === true) kind.hasMilliseconds = true;

  return kind;
}

export type SplitDurationOptions = {
  value: unknown;
  /** Days on their own; otherwise they count as hours. */
  hasDays?: boolean;
};

/** A duration in whole parts; the parts are never negative, the sign stands apart. */
export type SplitDuration = {
  isNegative: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  milliseconds: number;
};

/**
 * Splits an HA duration into its sign and whole parts, for the duration editor. Without a value all
 * of them are zero.
 *
 * @returns null when those parts cannot hold it: a template, or finer than a millisecond. Such a value
 *   must not get the duration editor, which would change it.
 * @example
 * splitDuration({ value: "-01:30:00.5" })
 * // { isNegative: true, days: 0, hours: 1, minutes: 30, seconds: 0, milliseconds: 500 }
 */
export function splitDuration({
  value,
  hasDays = false,
}: SplitDurationOptions): SplitDuration | null {
  const total = value === undefined ? 0 : toMilliseconds(value);

  if (total === null || !Number.isInteger(total)) return null;

  const size = Math.abs(total);
  const days = hasDays ? Math.floor(size / MS.days) : 0;
  const rest = size - days * MS.days;

  return {
    isNegative: total < 0,
    days,
    hours: Math.floor(rest / MS.hours),
    minutes: Math.floor((rest % MS.hours) / MS.minutes),
    seconds: Math.floor((rest % MS.minutes) / MS.seconds),
    milliseconds: rest % MS.seconds,
  };
}

export type JoinDurationOptions = {
  days?: number;
  hours: number;
  minutes: number;
  seconds: number;
  milliseconds?: number;
  isNegative?: boolean;
  /** Writes the days as a part of their own, as HA's editor does for such a field. */
  hasDays?: boolean;
  /** A new one is written as text. */
  isText?: boolean;
  /** The value before the edit; undefined for a new one. */
  original?: unknown;
};

/**
 * The duration in the form it had: text stays text, seconds stay seconds. A new one is written as
 * HA's own editor does, e.g. `{ hours: 0, minutes: 5, seconds: 0 }`, a negative one with every part
 * negative. Milliseconds are only written where there are some, or were before.
 *
 * @example joinDuration({ hours: 0, minutes: 6, seconds: 0, original: "00:05:00" }) // "00:06:00"
 */
export function joinDuration({
  days = 0,
  hours,
  minutes,
  seconds,
  milliseconds = 0,
  isNegative = false,
  hasDays = false,
  isText = false,
  original,
}: JoinDurationOptions): DurationParts | string | number {
  const length =
    days * MS.days +
    hours * MS.hours +
    minutes * MS.minutes +
    seconds * MS.seconds +
    milliseconds * MS.milliseconds;
  const parts = [days, hours, minutes, seconds, milliseconds];
  const isPlain = parts.every((part) => Number.isInteger(part) && part >= 0);
  // Never "-0": it would not equal the zero HA has as default
  const signed = (part: number): number => (isNegative && part !== 0 ? -part : part);

  const text = original === undefined && isText ? EMPTY_CLOCK : original;

  if (isPlain && typeof text === "number") return signed(length / MS.seconds);
  if (isPlain && typeof text === "string") {
    const isClock = TEXT_DURATION.test(text.trim());
    const sign = isNegative && length > 0 ? "-" : "";

    return isClock ? sign + toClock(length) : String(signed(length / MS.seconds));
  }

  const result: DurationParts = {
    hours: signed(hours),
    minutes: signed(minutes),
    seconds: signed(seconds),
  };
  const isMillisecondsKept = milliseconds !== 0 || "milliseconds" in asRecord(original);
  if (isMillisecondsKept) result.milliseconds = signed(milliseconds);

  return hasDays ? { days: signed(days), ...result } : result;
}

/** True for the same length of time, however it is written: "00:05" and `{ minutes: 5 }`. */
export function isSameDuration(first: unknown, second: unknown): boolean {
  const total = toMilliseconds(first);

  return total !== null && total === toMilliseconds(second);
}

/** @example toClock(3_930_500) // "01:05:30.5" */
function toClock(length: number): string {
  const parts = [
    Math.floor(length / MS.hours),
    Math.floor((length % MS.hours) / MS.minutes),
    Math.floor((length % MS.minutes) / MS.seconds),
  ];
  const clock = parts.map((part) => String(part).padStart(2, "0")).join(":");
  const fraction = (length % MS.seconds) / MS.seconds;

  // "0.5" without its zero
  return fraction === 0 ? clock : clock + String(fraction).slice(1);
}

/** The duration as HA reads it, in milliseconds; null when it is none (e.g. a template). */
export function toMilliseconds(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? exact(value * MS.seconds) : null;
  if (typeof value === "string") return textToMilliseconds(value);
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  // An unknown part or a template in one of them: not a duration the app can read
  const parts = Object.entries(value).map(([part, amount]) => {
    const factor = FACTORS.get(part) ?? null;
    const number = toNumber(amount);

    return factor === null || number === null ? null : number * factor;
  });
  const known = parts.filter((part) => part !== null);
  if (known.length === 0 || known.length < parts.length) return null;

  return exact(known.reduce((total, part) => total + part, 0));
}

/** HA counts in microseconds; without this, 0.1 + 0.2 seconds would not be 300 ms. */
const exact = (milliseconds: number): number => Math.round(milliseconds * 1000) / 1000;

function textToMilliseconds(value: string): number | null {
  const seconds = toNumber(value);
  if (seconds !== null) return exact(seconds * MS.seconds);

  const match = TEXT_DURATION.exec(value.trim());
  if (!match) return null;

  const [, sign, hours, minutes, rest] = match;
  const size =
    Number(hours) * MS.hours + Number(minutes) * MS.minutes + Number(rest ?? 0) * MS.seconds;

  return exact(sign === "-" ? -size : size);
}

/** A number, also written as text ("5"); null for everything else. */
function toNumber(value: unknown): number | null {
  if (typeof value === "string" && value.trim() === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}
