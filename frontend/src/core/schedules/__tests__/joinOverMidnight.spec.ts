// Copied from core/schedules/__tests__/joinOverMidnight.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { blocksOfWeek } from "../scheduleBlocks";
import { emptyWeek, type HaScheduleWeek } from "../scheduleFormat";

const week = (days: Partial<HaScheduleWeek>): HaScheduleWeek => ({ ...emptyWeek(), ...days });

/** joinOverMidnight is not exported: it runs inside `blocksOfWeek`, which these specs go through. */
describe("blocks over midnight, joined when HA's week is read", () => {
  it("joins a block until 24:00 with the next day's from 00:00 with the same extras", () => {
    const blocks = blocksOfWeek(
      week({
        monday: [{ from: "22:00:00", to: "24:00:00", data: { mode: "night" } }],
        tuesday: [{ from: "00:00:00", to: "02:00:00", data: { mode: "night" } }],
      }),
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ start: 22 * 3600, end: 26 * 3600, data: { mode: "night" } });
  });

  it("keeps two blocks when the extras differ", () => {
    const blocks = blocksOfWeek(
      week({
        monday: [{ from: "22:00:00", to: "24:00:00", data: { mode: "night" } }],
        tuesday: [{ from: "00:00:00", to: "02:00:00", data: { mode: "day" } }],
      }),
    );

    expect(blocks).toHaveLength(2);
  });

  it("keeps touching blocks of one day apart", () => {
    const blocks = blocksOfWeek(
      week({
        monday: [
          { from: "06:00:00", to: "08:00:00" },
          { from: "08:00:00", to: "10:00:00" },
        ],
      }),
    );

    expect(blocks).toHaveLength(2);
  });

  it("joins Sunday night with Monday morning, over the end of the week", () => {
    const blocks = blocksOfWeek(
      week({
        sunday: [{ from: "23:00:00", to: "24:00:00" }],
        monday: [{ from: "00:00:00", to: "01:00:00" }],
      }),
    );

    expect(blocks).toHaveLength(1);
    expect((blocks[0]?.end ?? 0) - (blocks[0]?.start ?? 0)).toBe(2 * 3600);
  });

  it("joins a chain of days into one block", () => {
    const blocks = blocksOfWeek(
      week({
        monday: [{ from: "20:00:00", to: "24:00:00" }],
        tuesday: [{ from: "00:00:00", to: "24:00:00" }],
        wednesday: [{ from: "00:00:00", to: "04:00:00" }],
      }),
    );

    expect(blocks).toHaveLength(1);
    expect((blocks[0]?.end ?? 0) - (blocks[0]?.start ?? 0)).toBe((4 + 24 + 4) * 3600);
  });

  // `it.fails`: the test must fail until the fault is fixed. Review 0.17 (code quality, point 20): the extras are compared as JSON text, so the same extras
  // in another key order do not join. HA keeps `data` as a map, so its order is not a promise.
  it.fails(
    "joins blocks whose extras are the same in another key order (open question: this fails today, delete .fails when fixed)",
    () => {
      const blocks = blocksOfWeek(
        week({
          monday: [{ from: "22:00:00", to: "24:00:00", data: { a: 1, b: 2 } }],
          tuesday: [{ from: "00:00:00", to: "02:00:00", data: { b: 2, a: 1 } }],
        }),
      );

      expect(blocks).toHaveLength(1);
    },
  );
});
