import { nextStartAfter, runningAt, type ScheduleBlock } from "@/core/schedules/scheduleBlocks";
import {
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
  WEEKDAYS,
} from "@/core/schedules/scheduleFormat";

/** Intl's English weekday names, Monday first, as `formatToParts` gives them. */
const INTL_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_PER_WEEK = WEEKDAYS.length;

/**
 * Seconds since Monday 00:00 at `date`, on HA's clock: a schedule runs in HA's time zone, which
 * may differ from the browser's (a phone abroad). Without a zone, or with one the browser does not
 * know, the browser's own time.
 */
export function secondOfWeek(date: Date, timeZone?: string | null): number {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(date);
      const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? "";
      const day = INTL_WEEKDAYS.indexOf(part("weekday"));
      if (day >= 0) {
        return (
          day * SECONDS_PER_DAY +
          Number(part("hour")) * SECONDS_PER_HOUR +
          Number(part("minute")) * SECONDS_PER_MINUTE +
          Number(part("second"))
        );
      }
    } catch {
      // An unknown zone: the browser's time below
    }
  }
  const day = (date.getDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK;

  return (
    day * SECONDS_PER_DAY +
    date.getHours() * SECONDS_PER_HOUR +
    date.getMinutes() * SECONDS_PER_MINUTE +
    date.getSeconds()
  );
}

/**
 * On or off at a second of the week, until when, and the running block's extras. Worked out from
 * the whole block: HA's own `next_event` stops at midnight even when the block runs on.
 */
export type ScheduleNow =
  { isOn: true; until: number; block: ScheduleBlock } | { isOn: false; until: number | null };

export function scheduleNowAt(blocks: readonly ScheduleBlock[], second: number): ScheduleNow {
  const running = runningAt(blocks, second);
  if (running) return { isOn: true, until: running.end, block: running };

  return { isOn: false, until: nextStartAfter(blocks, second) };
}
