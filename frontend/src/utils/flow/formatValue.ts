import { formatNumber, formatWithUnit } from "@/utils/formatNumber";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { durationKind, MS, toMilliseconds } from "./duration";

/** An option in words: its name, and what it does. */
export type OptionText = { label: string; hint: string };

/** Small words the formatters need, from the locale files. */
export type FormatTexts = {
  yes: string;
  no: string;
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  /** The UI language, so numbers read "21,5" in German and "21.5" in English. */
  locale: string;
  /** "25 %" in German, "25%" in English, for an already formatted "25". */
  percent: (value: string) => string;
  /** An offset in words: none, "30 min vorher", "30 min nachher". */
  offset: {
    none: string;
    before: (duration: string) => string;
    after: (duration: string) => string;
  };
  /** The options of a "behavior" field: HA's mode ("trigger", "condition") → value → words. */
  behaviors: Record<string, Record<string, OptionText>>;
};

const LIST_SEPARATOR = ", ";
/** Longer JSON in a chip helps nobody; the technical view shows the whole block. */
const MAX_JSON_LENGTH = 60;

export type FormatDurationOptions = {
  /** "HH:MM:SS" (or "HH:MM"), seconds as a number, or `{ hours, minutes, seconds, … }`. */
  value: unknown;
  /** Days on their own ("1 d 2 h"); otherwise they count as hours ("26 h"). */
  hasDays?: boolean;
  texts: FormatTexts;
};

/**
 * Turns an HA duration into short text.
 *
 * @returns e.g. "1 h 5 min", "0.4 s" or "-30 min"; "0 s" for zero; the raw value when it cannot be
 *   read.
 * @example formatDuration({ value: "00:05:00", texts }) // "5 min"
 */
export function formatDuration({ value, hasDays, texts }: FormatDurationOptions): string {
  const total = toMilliseconds(value);

  if (total === null) return formatGeneric(value);

  return (total < 0 ? "-" : "") + lengthText({ size: Math.abs(total), hasDays, texts });
}

/**
 * Turns an offset into words.
 *
 * @returns e.g. "30 min vorher", "1 h nachher" or "Kein Versatz"; the raw value when it cannot be
 *   read.
 */
export function formatOffset({ value, hasDays, texts }: FormatDurationOptions): string {
  const total = toMilliseconds(value);

  if (total === null) return formatGeneric(value);
  if (total === 0) return texts.offset.none;

  const length = lengthText({ size: Math.abs(total), hasDays, texts });

  return total < 0 ? texts.offset.before(length) : texts.offset.after(length);
}

/** A length of time in milliseconds as "1 h 5 min"; "0 s" for none. */
function lengthText({
  size,
  hasDays,
  texts,
}: {
  size: number;
  hasDays?: boolean;
  texts: FormatTexts;
}): string {
  const days = hasDays ? Math.floor(size / MS.days) : 0;
  const rest = size - days * MS.days;
  const hours = Math.floor(rest / MS.hours);
  const minutes = Math.floor((rest % MS.hours) / MS.minutes);
  const seconds = (rest % MS.minutes) / MS.seconds;
  const secondsText = formatNumber({ value: seconds, locale: texts.locale });
  const pieces = [
    days ? `${days} ${texts.days}` : "",
    hours ? `${hours} ${texts.hours}` : "",
    minutes ? `${minutes} ${texts.minutes}` : "",
    seconds ? `${secondsText} ${texts.seconds}` : "",
  ].filter(Boolean);

  return pieces.length ? pieces.join(" ") : `0 ${texts.seconds}`;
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
  const options = asRecord(selectorType ? selector?.[selectorType] : undefined);

  if (selectorType === "duration") {
    const { sign, hasDays } = durationKind(options);
    const format = sign === "offset" ? formatOffset : formatDuration;

    return format({ value, hasDays, texts });
  }
  if (selectorType === "entity") return formatEntities({ value, entityNames });
  if (selectorType === "automation_behavior" || selectorType === "select") {
    const labels = optionLabels({ type: selectorType, options, texts });
    const items = asList(value);
    const isKnown = items.some((item) => labels.has(String(item)));

    // Without words for it, it reads like any other value
    if (isKnown) {
      return items
        .map((item) => labels.get(String(item)) ?? formatGeneric(item))
        .join(LIST_SEPARATOR);
    }
  }
  if (typeof value === "boolean") return value ? texts.yes : texts.no;

  if (selectorType === "number" && typeof value === "number") {
    const unit = typeof options.unit_of_measurement === "string" ? options.unit_of_measurement : "";
    return unit
      ? formatWithUnit({ value, unit, locale: texts.locale, percent: texts.percent })
      : formatNumber({ value, locale: texts.locale });
  }
  // A number without a selector, e.g. a limit like "über 21,5"
  if (typeof value === "number") return formatNumber({ value, locale: texts.locale });

  return formatGeneric(value);
}

/** What the options of a selector are called, by value; those without words are left out. */
function optionLabels({
  type,
  options,
  texts,
}: {
  type: "automation_behavior" | "select";
  options: Record<string, unknown>;
  texts: FormatTexts;
}): Map<string, string> {
  if (type === "automation_behavior") {
    const words = texts.behaviors[String(options.mode)] ?? {};

    return new Map(Object.entries(words).map(([value, { label }]) => [value, label]));
  }

  const pairs = asList(options.options)
    .map(asRecord)
    .filter(({ label }) => typeof label === "string")
    .map(({ value, label }): [string, string] => [String(value), String(label)]);

  return new Map(pairs);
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
