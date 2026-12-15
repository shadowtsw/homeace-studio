// Copied from core/schedules/scheduleTime.ts by scripts/sync-core.mjs. Edit it there and run the script.
// Times of a schedule block: HA's "HH:MM:SS" ↔ seconds of the day.

import { SECONDS_PER_DAY, SECONDS_PER_HOUR, SECONDS_PER_MINUTE } from "./scheduleFormat";

/** "06:30", "06:30:15"; two digits each, like HA answers. */
const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;
const HOURS_PER_DAY = 24;
const MAX_MINUTE = 59;
const MAX_SECOND = 59;
const PAD = 2;

/**
 * Seconds of the day of a time HA stores, or null when it is no time.
 *
 * @param options.isEnd "24:00" (the end of the day) is only allowed as an end.
 */
export function secondsOfTime(text: unknown, { isEnd }: { isEnd: boolean }): number | null {
  if (typeof text !== "string") return null;

  const match = TIME_PATTERN.exec(text);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] === undefined ? 0 : Number(match[3]);
  if (minutes > MAX_MINUTE || seconds > MAX_SECOND) return null;
  if (hours === HOURS_PER_DAY)
    return isEnd && minutes === 0 && seconds === 0 ? SECONDS_PER_DAY : null;
  if (hours > HOURS_PER_DAY) return null;

  return hours * SECONDS_PER_HOUR + minutes * SECONDS_PER_MINUTE + seconds;
}

const two = (value: number): string => String(value).padStart(PAD, "0");

/** HA's form of a time of the day: "06:30:00"; the whole day as "24:00:00". */
export function timeOfSeconds(secondsOfDay: number): string {
  const hours = Math.floor(secondsOfDay / SECONDS_PER_HOUR);
  const minutes = Math.floor((secondsOfDay % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = secondsOfDay % SECONDS_PER_MINUTE;

  return `${two(hours)}:${two(minutes)}:${two(seconds)}`;
}

/** What the editor shows: "06:30", or "06:30:15" when HA has seconds there; the end of a day "24:00". */
export function shownTime(secondsOfDay: number): string {
  const full = timeOfSeconds(secondsOfDay);

  return secondsOfDay % SECONDS_PER_MINUTE === 0 ? full.slice(0, -3) : full;
}

/**
 * A time the user typed: "6", "630", "6:30", "06.30", "6:30:15". Null when it is none.
 *
 * @param options.isEnd "24" / "24:00" only as an end.
 */
export function parseTypedTime(text: string, { isEnd }: { isEnd: boolean }): number | null {
  const cleaned = text.trim().replace(".", ":");
  const compact = /^(\d{1,2})(\d{2})$/.exec(cleaned);
  const parts = compact ? [compact[1] ?? "", compact[2] ?? ""] : cleaned.split(":");

  if (parts.length > 3 || parts.some((part) => !/^\d{1,2}$/.test(part))) return null;

  const [hours = "0", minutes = "0", seconds = "0"] = parts;
  return secondsOfTime(`${two(Number(hours))}:${two(Number(minutes))}:${two(Number(seconds))}`, {
    isEnd,
  });
}
