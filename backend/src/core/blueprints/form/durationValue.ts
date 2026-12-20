// Copied from core/blueprints/form/durationValue.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isRecord } from "../import/tree";

/** The parts HA's duration object takes (`cv.time_period_dict`), in seconds. */
const PART_SECONDS: Record<string, number> = {
  days: 86400,
  hours: 3600,
  minutes: 60,
  seconds: 1,
  milliseconds: 0.001,
};

/** "h:mm", "h:mm:ss" or with fractions of a second, with a sign, as `cv.time_period_str` reads. */
const CLOCK_TEXT = /^([+-]?)(\d+):(\d+)(?::(\d+(?:\.\d+)?))?$/;

/** A number written as text, as Python's `float()` reads it: "300", " 5 ", "+1.5", "1e2". */
const NUMBER_TEXT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** A number, or a text that is one; null for anything else (a template, "5 min"). */
function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !NUMBER_TEXT.test(value.trim())) return null;
  const number = Number(value.trim());
  return Number.isFinite(number) ? number : null;
}

/**
 * The seconds Home Assistant reads in this value (`cv.time_period`, HA 2026.12), or null when it
 * reads none: seconds as a number or text, "0:05:00", "00:05" (hours and minutes: two parts are
 * h:mm), a sign in front, or an object with days, hours, minutes, seconds, milliseconds, each a
 * number or a text that is one. Negative values are readable (an offset); `positive_time_period`
 * refuses them where only a length makes sense. Templates are not read here.
 */
export function durationSeconds(value: unknown): number | null {
  if (typeof value === "string") {
    const clock = CLOCK_TEXT.exec(value.trim());
    if (clock) {
      const [, sign, hours, minutes, seconds] = clock;
      const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds ?? 0);
      return sign === "-" ? -total : total;
    }
  }
  if (!isRecord(value)) return numberOf(value);
  const keys = Object.keys(value);
  if (keys.length === 0 || keys.some((key) => !Object.hasOwn(PART_SECONDS, key))) return null;
  let total = 0;
  for (const key of keys) {
    const part = numberOf(value[key]);
    if (part === null) return null;
    total += part * (PART_SECONDS[key] ?? 0);
  }
  return total;
}

/** Whether Home Assistant reads this as a duration ("5 min" it does not). */
export const isReadableDuration = (value: unknown): boolean => durationSeconds(value) !== null;
