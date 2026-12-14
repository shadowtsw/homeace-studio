import { describe, expect, it } from "vitest";

import type { ScheduleBlock } from "@/core/schedules/scheduleBlocks";

import { scheduleNowAt, secondOfWeek } from "../scheduleNow";

const HOUR = 3600;
const DAY = 86_400;
const WEEK = 7 * DAY;

/** Monday 14.12.2026 23:30:15 UTC: a fixed moment, no wall clock. */
const MOMENT = new Date(Date.UTC(2026, 11, 14, 23, 30, 15));

describe("secondOfWeek", () => {
  it("counts on the clock of HA's time zone, not the browser's", () => {
    // Berlin is UTC+1 in December: already Tuesday 00:30:15
    expect(secondOfWeek(MOMENT, "Europe/Berlin")).toBe(DAY + 30 * 60 + 15);
    // New York is UTC-5: still Monday 18:30:15
    expect(secondOfWeek(MOMENT, "America/New_York")).toBe(18 * HOUR + 30 * 60 + 15);
    expect(secondOfWeek(MOMENT, "UTC")).toBe(23 * HOUR + 30 * 60 + 15);
  });

  it("counts midnight as hour 0, not 24", () => {
    const midnight = new Date(Date.UTC(2026, 11, 14, 0, 0, 0));
    expect(secondOfWeek(midnight, "UTC")).toBe(0);
  });

  it("starts the week on Monday and ends it on Sunday", () => {
    const sunday = new Date(Date.UTC(2026, 11, 20, 23, 59, 59));
    expect(secondOfWeek(sunday, "UTC")).toBe(WEEK - 1);
  });

  it("takes the browser's time without a zone or with one it does not know", () => {
    const local = secondOfWeek(MOMENT);
    expect(secondOfWeek(MOMENT, null)).toBe(local);
    expect(secondOfWeek(MOMENT, "")).toBe(local);
    expect(secondOfWeek(MOMENT, "Mars/Olympus_Mons")).toBe(local);
  });

  it("is always inside one week", () => {
    const local = secondOfWeek(MOMENT);
    expect(local).toBeGreaterThanOrEqual(0);
    expect(local).toBeLessThan(WEEK);
  });
});

const block = (id: string, start: number, end: number): ScheduleBlock => ({
  id,
  start,
  end,
  data: {},
});

describe("scheduleNowAt", () => {
  const blocks = [block("a", 6 * HOUR, 8 * HOUR), block("b", DAY + 6 * HOUR, DAY + 8 * HOUR)];

  it("is on inside a block, until its end, with the block", () => {
    expect(scheduleNowAt(blocks, 7 * HOUR)).toEqual({
      isOn: true,
      until: 8 * HOUR,
      block: blocks[0],
    });
  });

  it("is on at the start and off at the end of a block", () => {
    expect(scheduleNowAt(blocks, 6 * HOUR)).toMatchObject({ isOn: true });
    expect(scheduleNowAt(blocks, 8 * HOUR)).toMatchObject({ isOn: false });
  });

  it("is off between blocks, until the next start", () => {
    expect(scheduleNowAt(blocks, 9 * HOUR)).toEqual({ isOn: false, until: DAY + 6 * HOUR });
  });

  it("goes on into the next week after the last block", () => {
    expect(scheduleNowAt(blocks, DAY + 9 * HOUR)).toEqual({
      isOn: false,
      until: WEEK + 6 * HOUR,
    });
  });

  it("is on until the end of the whole block over midnight, not until midnight", () => {
    const night = [block("n", 22 * HOUR, DAY + 2 * HOUR)];
    expect(scheduleNowAt(night, 23 * HOUR)).toMatchObject({ isOn: true, until: DAY + 2 * HOUR });
    expect(scheduleNowAt(night, DAY + HOUR)).toMatchObject({ isOn: true, until: DAY + 2 * HOUR });
  });

  it("is on in the Monday morning part of a block that began on Sunday", () => {
    const wrap = [block("w", WEEK - HOUR, WEEK + HOUR)];
    expect(scheduleNowAt(wrap, 30 * 60)).toMatchObject({ isOn: true, until: WEEK + HOUR });
  });

  it("is off without blocks and has nothing to wait for", () => {
    expect(scheduleNowAt([], 7 * HOUR)).toEqual({ isOn: false, until: null });
  });
});
