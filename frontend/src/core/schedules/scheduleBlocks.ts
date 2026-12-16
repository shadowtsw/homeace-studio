// Copied from core/schedules/scheduleBlocks.ts by scripts/sync-core.mjs. Edit it there and run the script.
// The week editor's model: a block in seconds of the week, which may run over midnight (and past
// Sunday into Monday). HA stores the same as blocks per day: split when saving, joined when reading.
//
// Rules (owner, 10.12.2026, dummy v82):
// - Only over midnight are two blocks joined: one ending at 24:00 and the next day's starting at
//   00:00 with the same extras. Touching blocks on one day stay two, also with the same extras.
// - "Mo–Fr" is no stored group: the same time with the same extras on several days belongs
//   together, worked out when shown (groupOf).
// - Seconds from HA stay as they are until the block is moved (the round trip is exact).

import {
  SECONDS_PER_DAY,
  SECONDS_PER_WEEK,
  WEEKDAYS,
  weekdayOf,
  emptyWeek,
  type HaScheduleBlock,
  type HaScheduleWeek,
  type ScheduleData,
  type Weekday,
} from "./scheduleFormat";
import { secondsOfTime, timeOfSeconds } from "./scheduleTime";

/** `start` in [0, one week), `end` after it and less than a week later. */
export type ScheduleBlock = { id: string; start: number; end: number; data: ScheduleData };

/** The part of a block on one day row. */
export type ScheduleBlockPiece = {
  /** 0 = Monday. */
  day: number;
  /** Seconds of that day. */
  from: number;
  to: number;
  /** The piece with the block's start (it carries the start anchor and the label). */
  isFirst: boolean;
  /** The piece with the block's end. */
  isLast: boolean;
};

const ID_PREFIX = "b";

/** The day (0 = Monday) a second of the week falls on; seconds past Sunday wrap to Monday. */
export function dayOf(second: number): number {
  return Math.floor(wrap(second) / SECONDS_PER_DAY);
}

/** The day the block ends on (an end at 24:00 belongs to that day, not the next). */
export function endDayOf(block: Pick<ScheduleBlock, "end">): number {
  return dayOf(block.end - 1);
}

function wrap(second: number): number {
  return ((second % SECONDS_PER_WEEK) + SECONDS_PER_WEEK) % SECONDS_PER_WEEK;
}

/** Extras compared regardless of their order (for groups and colours). */
export function dataSignature(data: ScheduleData): string {
  return JSON.stringify(
    Object.keys(data)
      .sort()
      .map((key) => [key, data[key]]),
  );
}

/** Whether a block has no extras. */
export function hasData(block: Pick<ScheduleBlock, "data">): boolean {
  return Object.keys(block.data).length > 0;
}

/** Whether a block spans more than one day row. */
export function spansDays(block: ScheduleBlock): boolean {
  return dayOf(block.start) !== endDayOf(block) || block.end - block.start > SECONDS_PER_DAY;
}

/**
 * HA's week → the editor's blocks. A block until 24:00 and the next day's block from 00:00 with
 * exactly the same extras become one block over midnight.
 */
export function blocksOfWeek(week: Partial<HaScheduleWeek>): ScheduleBlock[] {
  const blocks: Omit<ScheduleBlock, "id">[] = [];

  WEEKDAYS.forEach((day, index) => {
    for (const block of week[day] ?? []) {
      const from = secondsOfTime(block.from, { isEnd: false });
      const to = secondsOfTime(block.to, { isEnd: true });
      if (from === null || to === null) continue;
      blocks.push({
        start: index * SECONDS_PER_DAY + from,
        end: index * SECONDS_PER_DAY + to,
        data: { ...block.data },
      });
    }
  });
  blocks.sort((one, other) => one.start - other.start);
  joinOverMidnight(blocks);

  return blocks.map((block, index) => ({ id: ID_PREFIX + String(index + 1), ...block }));
}

function joinOverMidnight(blocks: Omit<ScheduleBlock, "id">[]): void {
  // Extras are a map: the same extras in another key order are the same
  const sameData = (one: ScheduleData, other: ScheduleData): boolean =>
    dataSignature(one) === dataSignature(other);

  for (let isJoined = true; isJoined;) {
    isJoined = false;
    for (const block of blocks) {
      if (block.end % SECONDS_PER_DAY !== 0) continue;
      const next = blocks.find(
        (other) =>
          other !== block && other.start === wrap(block.end) && sameData(other.data, block.data),
      );
      const length = block.end - block.start + (next ? next.end - next.start : 0);
      if (!next || length >= SECONDS_PER_WEEK) continue;

      block.end += next.end - next.start;
      blocks.splice(blocks.indexOf(next), 1);
      isJoined = true;
      break;
    }
  }
}

/** The editor's blocks → HA's week: per day, never over midnight, sorted, "24:00:00" as a day's end. */
export function weekOfBlocks(blocks: readonly ScheduleBlock[]): HaScheduleWeek {
  const week = emptyWeek();
  const starts = new Map<HaScheduleBlock, number>();

  for (const block of blocks) {
    for (const piece of piecesOf(block)) {
      const item: HaScheduleBlock = {
        from: timeOfSeconds(piece.from),
        to: timeOfSeconds(piece.to),
      };
      if (hasData(block)) item.data = { ...block.data };
      week[weekdayOf(piece.day)].push(item);
      starts.set(item, piece.from);
    }
  }
  for (const day of WEEKDAYS) {
    week[day].sort((one, other) => (starts.get(one) ?? 0) - (starts.get(other) ?? 0));
  }

  return week;
}

/** The pieces of a block per day row. */
export function piecesOf(block: ScheduleBlock): ScheduleBlockPiece[] {
  const pieces: ScheduleBlockPiece[] = [];

  for (let at = block.start; at < block.end;) {
    const dayStart = Math.floor(at / SECONDS_PER_DAY) * SECONDS_PER_DAY;
    const to = Math.min(block.end, dayStart + SECONDS_PER_DAY);
    pieces.push({
      day: dayOf(dayStart),
      from: at - dayStart,
      to: to - dayStart,
      isFirst: at === block.start,
      isLast: to === block.end,
    });
    at = to;
  }

  return pieces;
}

/** How HA stores one block: one entry per day it touches. */
export function haPartsOf(block: ScheduleBlock): { day: Weekday; from: string; to: string }[] {
  return piecesOf(block).map((piece) => ({
    day: weekdayOf(piece.day),
    from: timeOfSeconds(piece.from),
    to: timeOfSeconds(piece.to),
  }));
}

/** Whether two blocks share time, also across the end of the week (touching is fine). */
export function overlaps(
  one: Omit<ScheduleBlock, "id" | "data">,
  other: Omit<ScheduleBlock, "id" | "data">,
): boolean {
  return [-SECONDS_PER_WEEK, 0, SECONDS_PER_WEEK].some(
    (shift) => one.start < other.end + shift && other.start + shift < one.end,
  );
}

export type PlacementCheck =
  | { isOk: true }
  | { isOk: false; reason: "order" | "tooLong" }
  | { isOk: false; reason: "overlap"; hit: ScheduleBlock };

/**
 * Whether blocks may take new places: each must end after it starts and be shorter than a week, and
 * none may overlap another (the others, or each other).
 */
export function checkPlacement(
  blocks: readonly ScheduleBlock[],
  moved: readonly ScheduleBlock[],
): PlacementCheck {
  const movedIds = new Set(moved.map((block) => block.id));
  const rest = blocks.filter((block) => !movedIds.has(block.id));

  for (const block of moved) {
    if (block.end <= block.start) return { isOk: false, reason: "order" };
    if (block.end - block.start >= SECONDS_PER_WEEK) return { isOk: false, reason: "tooLong" };
    const hit =
      rest.find((other) => overlaps(block, other)) ??
      moved.find((other) => other !== block && overlaps(block, other));
    if (hit) return { isOk: false, reason: "overlap", hit };
  }

  return { isOk: true };
}

/** Puts blocks at their new places (or adds them), the start back into the week, sorted. */
export function applyPlacement(
  blocks: readonly ScheduleBlock[],
  moved: readonly ScheduleBlock[],
): ScheduleBlock[] {
  const byId = new Map(moved.map((block) => [block.id, normalized(block)]));
  const placed = blocks.map((block) => byId.get(block.id) ?? block);
  const added = moved.filter((block) => !blocks.some((other) => other.id === block.id));

  return [...placed, ...added.map(normalized)].sort((one, other) => one.start - other.start);
}

function normalized(block: ScheduleBlock): ScheduleBlock {
  const start = wrap(block.start);

  return { ...block, start, end: start + (block.end - block.start) };
}

/** Blocks that belong together when shown: same time of day, same length, same extras. */
export function groupKeyOf(block: ScheduleBlock): string {
  return `${block.start % SECONDS_PER_DAY}|${block.end - block.start}|${dataSignature(block.data)}`;
}

/** The block and every other with the same time and extras (on other days). */
export function groupOf(blocks: readonly ScheduleBlock[], block: ScheduleBlock): ScheduleBlock[] {
  const key = groupKeyOf(block);

  return blocks.filter((other) => groupKeyOf(other) === key);
}

/** An id no block has yet. */
export function nextBlockId(blocks: readonly ScheduleBlock[]): string {
  const highest = blocks.reduce((most, block) => {
    const number = Number(block.id.slice(ID_PREFIX.length));
    return Number.isInteger(number) && number > most ? number : most;
  }, 0);

  return ID_PREFIX + String(highest + 1);
}

/** Rounds a second to the editor's grid. */
export function snapped(second: number, step: number): number {
  return Math.round(second / step) * step;
}

/**
 * The block running at a second of the week, or null. HA's own `next_event` stops at midnight even
 * when the block runs on (it stores two), so "on until …" is worked out here from the whole block.
 */
export function runningAt(blocks: readonly ScheduleBlock[], second: number): ScheduleBlock | null {
  const at = wrap(second);

  return (
    blocks.find(
      (block) =>
        (block.start <= at && at < block.end) ||
        (block.start <= at + SECONDS_PER_WEEK && at + SECONDS_PER_WEEK < block.end),
    ) ?? null
  );
}

/** The next start after a second of the week (may lie in the next week), or null without blocks. */
export function nextStartAfter(blocks: readonly ScheduleBlock[], second: number): number | null {
  const at = wrap(second);
  const starts = blocks.map((block) =>
    block.start > at ? block.start : block.start + SECONDS_PER_WEEK,
  );

  return starts.length > 0 ? Math.min(...starts) : null;
}
