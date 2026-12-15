// Copied from core/schedules/scheduleCheck.ts by scripts/sync-core.mjs. Edit it there and run the script.
// The strict check of a week before it goes to HA. The backend runs it on every save; the editor
// runs the same one, so it never refuses what the backend accepts.

import {
  SCHEDULE_DATA_KEY_PATTERN,
  SCHEDULE_DATA_TEXT_MAX_LENGTH,
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
  SCHEDULE_RESERVED_DATA_KEYS,
  WEEKDAYS,
  type HaScheduleBlock,
  type HaScheduleWeek,
  type ScheduleData,
  type Weekday,
} from "./scheduleFormat";
import { secondsOfTime, timeOfSeconds } from "./scheduleTime";

export const SCHEDULE_PROBLEM = {
  /** Not a week of lists of blocks, or a field HA does not know. */
  shape: "shape",
  /** A time that is none ("25:00", "24:00" as a start). */
  time: "time",
  /** From is not before To. */
  order: "order",
  /** Two blocks of one day overlap (touching is fine). */
  overlap: "overlap",
  /** More blocks on one day than SCHEDULE_MAX_BLOCKS_PER_DAY. */
  tooManyBlocks: "tooManyBlocks",
  /** More extras on one block than SCHEDULE_MAX_DATA_KEYS. */
  tooManyData: "tooManyData",
  /** The name of an extra breaks the rule (and HA does not have it yet). */
  dataKey: "dataKey",
  /** The name of an extra is one HA gives the entity itself. */
  dataKeyReserved: "dataKeyReserved",
  /** A value that is neither text, a finite number nor yes/no. */
  dataValue: "dataValue",
  /** A text value longer than SCHEDULE_DATA_TEXT_MAX_LENGTH. */
  dataText: "dataText",
} as const;

export type ScheduleProblemCode = (typeof SCHEDULE_PROBLEM)[keyof typeof SCHEDULE_PROBLEM];

export type ScheduleProblem = {
  code: ScheduleProblemCode;
  day?: Weekday;
  /** The block on that day, counted from 0 in the order it was sent. */
  index?: number;
  /** The extra concerned. */
  key?: string;
};

/** What HA has already: names and long texts of extras that stay even if they break the rules. */
export type ScheduleKept = { keys: ReadonlySet<string>; texts: ReadonlySet<string> };

const UNSAFE_KEY = "__proto__";

export const NOTHING_KEPT: ScheduleKept = { keys: new Set(), texts: new Set() };

/** The extras HA has stored in a week, so a save may send them back as they are. */
export function keptOf(week: Partial<Record<string, unknown>> | null | undefined): ScheduleKept {
  const keys = new Set<string>();
  const texts = new Set<string>();

  for (const day of WEEKDAYS) {
    const blocks = week?.[day];
    if (!Array.isArray(blocks)) continue;
    for (const block of blocks) {
      const data = isPlainObject(block) ? block.data : undefined;
      if (!isPlainObject(data)) continue;
      for (const [key, value] of Object.entries(data)) {
        keys.add(key);
        if (typeof value === "string") texts.add(value);
      }
    }
  }

  return { keys, texts };
}

export type ReadScheduleWeekResult =
  { week: HaScheduleWeek; problem?: undefined } | { week?: undefined; problem: ScheduleProblem };

/**
 * Checks a week from outside and builds a fresh one from it: only the seven days, per block only
 * `from`, `to` and `data`, times as "HH:MM:SS", blocks sorted by their start (HA keeps the order
 * it gets). Never passes anything through.
 *
 * @param kept Extras HA has already (keptOf); their names and texts are not held to the rules.
 */
export function readScheduleWeek(
  raw: unknown,
  kept: ScheduleKept = NOTHING_KEPT,
): ReadScheduleWeekResult {
  if (!isPlainObject(raw)) return { problem: { code: SCHEDULE_PROBLEM.shape } };

  const unknownDay = Object.keys(raw).find((key) => !(WEEKDAYS as readonly string[]).includes(key));
  if (unknownDay !== undefined) return { problem: { code: SCHEDULE_PROBLEM.shape } };

  const week = {} as HaScheduleWeek;
  for (const day of WEEKDAYS) {
    const read = readDay({ day, raw: raw[day] ?? [], kept });
    if ("problem" in read) return { problem: read.problem };
    week[day] = read.blocks;
  }

  return { week };
}

type ReadDayResult = { blocks: HaScheduleBlock[] } | { problem: ScheduleProblem };

function readDay({
  day,
  raw,
  kept,
}: {
  day: Weekday;
  raw: unknown;
  kept: ScheduleKept;
}): ReadDayResult {
  if (!Array.isArray(raw)) return { problem: { code: SCHEDULE_PROBLEM.shape, day } };
  if (raw.length > SCHEDULE_MAX_BLOCKS_PER_DAY) {
    return { problem: { code: SCHEDULE_PROBLEM.tooManyBlocks, day } };
  }

  const read: { start: number; end: number; index: number; block: HaScheduleBlock }[] = [];
  for (const [index, item] of raw.entries()) {
    const at = { day, index };
    if (!isPlainObject(item)) return { problem: { code: SCHEDULE_PROBLEM.shape, ...at } };
    if (Object.keys(item).some((key) => !["from", "to", "data"].includes(key))) {
      return { problem: { code: SCHEDULE_PROBLEM.shape, ...at } };
    }

    const start = secondsOfTime(item.from, { isEnd: false });
    const end = secondsOfTime(item.to, { isEnd: true });
    if (start === null || end === null) return { problem: { code: SCHEDULE_PROBLEM.time, ...at } };
    if (start >= end) return { problem: { code: SCHEDULE_PROBLEM.order, ...at } };

    const data = readData({ raw: item.data, kept });
    if ("problem" in data) return { problem: { ...data.problem, ...at } };

    const block: HaScheduleBlock = { from: timeOfSeconds(start), to: timeOfSeconds(end) };
    if (data.data) block.data = data.data;
    read.push({ start, end, index, block });
  }

  read.sort((one, other) => one.start - other.start);
  for (let position = 1; position < read.length; position++) {
    const current = read[position];
    const before = read[position - 1];
    if (current && before && current.start < before.end) {
      return { problem: { code: SCHEDULE_PROBLEM.overlap, day, index: current.index } };
    }
  }

  return { blocks: read.map((entry) => entry.block) };
}

type ReadDataResult = { data: ScheduleData | undefined } | { problem: ScheduleProblem };

function readData({ raw, kept }: { raw: unknown; kept: ScheduleKept }): ReadDataResult {
  if (raw === undefined) return { data: undefined };
  if (!isPlainObject(raw)) return { problem: { code: SCHEDULE_PROBLEM.shape } };

  const entries = Object.entries(raw);
  if (entries.length > SCHEDULE_MAX_DATA_KEYS) {
    return { problem: { code: SCHEDULE_PROBLEM.tooManyData } };
  }

  for (const [key, value] of entries) {
    const problem = dataProblem({ key, value, kept });
    if (problem) return { problem: { code: problem, key } };
  }
  // fromEntries defines own properties: a key "__proto__" could never change the prototype
  const data = Object.fromEntries(entries) as ScheduleData;

  return { data: entries.length > 0 ? data : undefined };
}

/** What is wrong with one extra, or null. The editor asks the same while typing. */
export function dataProblem({
  key,
  value,
  kept = NOTHING_KEPT,
}: {
  key: string;
  value: unknown;
  kept?: ScheduleKept;
}): ScheduleProblemCode | null {
  // Never a key that means the prototype in JavaScript, even when HA has it
  if (key === UNSAFE_KEY) return SCHEDULE_PROBLEM.dataKey;
  const isKeptKey = kept.keys.has(key);

  if (!isKeptKey && SCHEDULE_RESERVED_DATA_KEYS.includes(key)) {
    return SCHEDULE_PROBLEM.dataKeyReserved;
  }
  if (!isKeptKey && !SCHEDULE_DATA_KEY_PATTERN.test(key)) return SCHEDULE_PROBLEM.dataKey;

  if (typeof value === "boolean") return null;
  if (typeof value === "number") return Number.isFinite(value) ? null : SCHEDULE_PROBLEM.dataValue;
  if (typeof value !== "string") return SCHEDULE_PROBLEM.dataValue;
  if (value.length > SCHEDULE_DATA_TEXT_MAX_LENGTH && !kept.texts.has(value)) {
    return SCHEDULE_PROBLEM.dataText;
  }

  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
