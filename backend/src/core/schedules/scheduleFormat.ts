// Copied from core/schedules/scheduleFormat.ts by scripts/sync-core.mjs. Edit it there and run the script.
// HA's schedule helper (`schedule`): what it stores and the limits HomeAce Studio adds.
// HA keeps blocks per weekday, never over midnight and never overlapping (touching is fine);
// "24:00:00" ends a day. See docs/features/schedules.md.

/** HA's weekday keys, Monday first like HA's week. */
export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

/** The weekday key of day `day` (0 = Monday); days past Sunday wrap to Monday. */
export function weekdayOf(day: number): Weekday {
  return WEEKDAYS[((day % WEEKDAYS.length) + WEEKDAYS.length) % WEEKDAYS.length] ?? "monday";
}

export const SECONDS_PER_MINUTE = 60;
export const SECONDS_PER_HOUR = 3600;
export const SECONDS_PER_DAY = 86_400;
export const SECONDS_PER_WEEK = 7 * SECONDS_PER_DAY;
/** Dragging, arrow keys and "−" / "+" move in steps of 15 minutes; typing is exact to the minute. */
export const SCHEDULE_SNAP_SECONDS = 15 * SECONDS_PER_MINUTE;

/** A value of an extra ("Zusatzwert"): HA takes text, numbers and yes/no, nothing else. */
export type ScheduleValue = string | number | boolean;
export type ScheduleData = Record<string, ScheduleValue>;

/** One block as HA stores it: "HH:MM:SS", the end may be "24:00:00". */
export type HaScheduleBlock = { from: string; to: string; data?: ScheduleData };
export type HaScheduleWeek = Record<Weekday, HaScheduleBlock[]>;

/** At most this many blocks on one day (a 15-minute grid has 96). */
export const SCHEDULE_MAX_BLOCKS_PER_DAY = 100;
/** At most this many extras per block. */
export const SCHEDULE_MAX_DATA_KEYS = 20;
/** Names of extras: lower-case letters, digits and "_", not starting with a digit, at most 50. */
export const SCHEDULE_DATA_KEY_MAX_LENGTH = 50;
export const SCHEDULE_DATA_KEY_PATTERN = /^[a-z_][a-z0-9_]{0,49}$/;
/** Text values: at most this long (HA itself has no limit). */
export const SCHEDULE_DATA_TEXT_MAX_LENGTH = 255;
/**
 * Names HA gives the entity itself. An extra with such a name replaces HA's attribute while the
 * block runs (`icon` changes the symbol, `editable` and `next_event` lie), so they are refused.
 */
export const SCHEDULE_RESERVED_DATA_KEYS: readonly string[] = [
  "next_event",
  "editable",
  "friendly_name",
  "icon",
];

/** An empty week: every day without blocks. */
export function emptyWeek(): HaScheduleWeek {
  return Object.fromEntries(WEEKDAYS.map((day) => [day, []])) as unknown as HaScheduleWeek;
}
