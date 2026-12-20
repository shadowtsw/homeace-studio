// Copied from core/blueprints/form/durationValue.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isRecord } from "../import/tree";

/** The parts HA's duration object takes (`cv.time_period_dict`). */
const DURATION_PARTS = ["days", "hours", "minutes", "seconds", "milliseconds"];

/** "h:mm", "h:mm:ss" or with fractions of a second, as `cv.time_period_str` reads them. */
const CLOCK_TEXT = /^\d+:\d+(:\d+(\.\d+)?)?$/;

/** Seconds written as a text ("300", "1.5"): `cv.time_period_seconds` reads it. */
const SECONDS_TEXT = /^\d+(\.\d+)?$/;

const isCount = (value: unknown): boolean =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/**
 * Whether Home Assistant reads this as a duration: seconds as a number, "0:05:00", "00:05" (hours
 * and minutes, as HA reads two parts), seconds as a text, or an object with days, hours, minutes,
 * seconds or milliseconds. "5 min" and the like are not (HA refuses them with "Expected
 * HH:MM:SS"). Templates are not checked here; the caller leaves them out.
 */
export function isReadableDuration(value: unknown): boolean {
  if (isCount(value)) return true;
  if (typeof value === "string") {
    const text = value.trim();
    return CLOCK_TEXT.test(text) || SECONDS_TEXT.test(text);
  }
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length > 0 &&
    keys.every((key) => DURATION_PARTS.includes(key) && isCount(value[key]))
  );
}
