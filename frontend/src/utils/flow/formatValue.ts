import { formatNumber, formatWithUnit } from "@/utils/formatNumber";

/** Small words the formatters need, from the locale files. */
export type FormatTexts = {
  yes: string;
  no: string;
  hours: string;
  minutes: string;
  seconds: string;
  /** The UI language, so numbers read "21,5" in German and "21.5" in English. */
  locale: string;
  /** "25 %" in German, "25%" in English, for an already formatted "25". */
  percent: (value: string) => string;
};

const LIST_SEPARATOR = ", ";
/** Longer JSON in a chip helps nobody; the technical view shows the whole block. */
const MAX_JSON_LENGTH = 60;

const MS = { days: 86_400_000, hours: 3_600_000, minutes: 60_000, seconds: 1000, milliseconds: 1 };

/** The parts HA accepts, by name; a Map, so a part called "constructor" is none of them. */
const FACTORS = new Map<string, number>(Object.entries(MS));

/** HA's text form: "HH:MM", "HH:MM:SS" or "HH:MM:SS.F", with an optional sign. */
const TEXT_DURATION = /^([+-]?)(\d+):(\d+)(?::(\d+(?:\.\d+)?))?$/;

type DurationParts = { days?: number; hours?: number; minutes?: number; seconds?: number };

export type FormatDurationOptions = {
  /** "HH:MM:SS" (or "HH:MM"), seconds as a number, or `{ hours, minutes, seconds, … }`. */
  value: unknown;
  texts: FormatTexts;
};

/**
 * Turns an HA duration into short text.
 *
 * @returns e.g. "1 h 5 min", "0.4 s" or "-30 min"; "0 s" for zero; the raw value when it cannot be
 *   read.
 * @example formatDuration({ value: "00:05:00", texts }) // "5 min"
 */
export function formatDuration({ value, texts }: FormatDurationOptions): string {
  const total = toMilliseconds(value);

  if (total === null) return formatGeneric(value);

  const size = Math.abs(total);
  const hours = Math.floor(size / MS.hours);
  const minutes = Math.floor((size % MS.hours) / MS.minutes);
  const seconds = (size % MS.minutes) / MS.seconds;
  const secondsText = formatNumber({ value: seconds, locale: texts.locale });
  const pieces = [
    hours ? `${hours} ${texts.hours}` : "",
    minutes ? `${minutes} ${texts.minutes}` : "",
    seconds ? `${secondsText} ${texts.seconds}` : "",
  ].filter(Boolean);
  const sign = total < 0 ? "-" : "";

  return pieces.length ? sign + pieces.join(" ") : `0 ${texts.seconds}`;
}

/**
 * Splits an HA duration into whole hours, minutes and seconds, for the duration editor.
 *
 * @returns null when those three fields cannot hold it: a template, a negative duration (30 min
 *   before sunset) or fractions of a second. Such a value must not get the duration editor, which
 *   would change it.
 * @example splitDuration("01:30:00") // { hours: 1, minutes: 30, seconds: 0 }
 */
export function splitDuration(
  value: unknown,
): { hours: number; minutes: number; seconds: number } | null {
  const total = value === undefined ? 0 : toMilliseconds(value);

  if (total === null || total < 0 || total % MS.seconds !== 0) return null;

  return {
    hours: Math.floor(total / MS.hours),
    minutes: Math.floor((total % MS.hours) / MS.minutes),
    seconds: (total % MS.minutes) / MS.seconds,
  };
}

export type JoinDurationOptions = {
  hours: number;
  minutes: number;
  seconds: number;
  /** The value before the edit; undefined for a new one. */
  original?: unknown;
};

/**
 * The duration in the form it had: text stays text, seconds stay seconds. A new one is written as
 * HA's own editor does, e.g. `{ hours: 0, minutes: 5, seconds: 0 }`.
 *
 * @example joinDuration({ hours: 0, minutes: 6, seconds: 0, original: "00:05:00" }) // "00:06:00"
 */
export function joinDuration({
  hours,
  minutes,
  seconds,
  original,
}: JoinDurationOptions): DurationParts | string | number {
  const total = (hours * MS.hours + minutes * MS.minutes + seconds * MS.seconds) / MS.seconds;
  const isPlain = [hours, minutes, seconds].every((part) => Number.isInteger(part) && part >= 0);

  if (isPlain && typeof original === "number") return total;
  if (isPlain && typeof original === "string") {
    return TEXT_DURATION.test(original.trim()) ? toClock(total) : String(total);
  }

  return { hours, minutes, seconds };
}

/** @example toClock(3930) // "01:05:30" */
function toClock(totalSeconds: number): string {
  const parts = [
    Math.floor(totalSeconds / 3600),
    Math.floor((totalSeconds % 3600) / 60),
    totalSeconds % 60,
  ];

  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}

/** The duration as HA reads it, in milliseconds; null when it is none (e.g. a template). */
function toMilliseconds(value: unknown): number | null {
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

export type FormatValueOptions = {
  /** The stored value. */
  value: unknown;
  /** e.g. `{ number: { unit_of_measurement: "°C" } }`; null formats generically. */
  selector: Record<string, unknown> | null;
  /** Entity ID → friendly name, for entity selectors. */
  entityNames: Record<string, string>;
  texts: FormatTexts;
};

/**
 * Formats a config value for a chip, using the field's HA selector to choose how.
 */
export function formatValue({ value, selector, entityNames, texts }: FormatValueOptions): string {
  const selectorType = selector ? Object.keys(selector)[0] : undefined;
  const options = (selectorType ? selector?.[selectorType] : undefined) as
    Record<string, unknown> | undefined;

  if (selectorType === "duration") return formatDuration({ value, texts });
  if (selectorType === "entity") return formatEntities({ value, entityNames });
  if (typeof value === "boolean") return value ? texts.yes : texts.no;

  if (selectorType === "number" && typeof value === "number") {
    const unit =
      typeof options?.unit_of_measurement === "string" ? options.unit_of_measurement : "";
    return unit
      ? formatWithUnit({ value, unit, locale: texts.locale, percent: texts.percent })
      : formatNumber({ value, locale: texts.locale });
  }
  // A number without a selector, e.g. a limit like "über 21,5"
  if (typeof value === "number") return formatNumber({ value, locale: texts.locale });

  return formatGeneric(value);
}

export type FormatEntitiesOptions = {
  value: unknown;
  entityNames: Record<string, string>;
};

/** One or more entity IDs as their friendly names, e.g. "Licht Terrasse, Gartenwege". */
export function formatEntities({ value, entityNames }: FormatEntitiesOptions): string {
  const ids = Array.isArray(value) ? value : [value];

  return ids.map((id) => entityNames[String(id)] ?? String(id)).join(LIST_SEPARATOR);
}

function formatGeneric(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatGeneric).join(LIST_SEPARATOR);
  if (value && typeof value === "object") {
    const json = JSON.stringify(value);
    return json.length > MAX_JSON_LENGTH ? `${json.slice(0, MAX_JSON_LENGTH)}…` : json;
  }

  return String(value);
}
