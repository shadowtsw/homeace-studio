// Copied from core/schedules/__tests__/scheduleBlocks.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  applyPlacement,
  blocksOfWeek,
  checkPlacement,
  dataSignature,
  groupOf,
  haPartsOf,
  nextBlockId,
  nextStartAfter,
  piecesOf,
  runningAt,
  weekOfBlocks,
  type ScheduleBlock,
} from "../scheduleBlocks";
import {
  SECONDS_PER_DAY,
  SECONDS_PER_WEEK,
  emptyWeek,
  type HaScheduleWeek,
} from "../scheduleFormat";

const HOUR = 3600;
const week = (days: Partial<HaScheduleWeek>): HaScheduleWeek => ({ ...emptyWeek(), ...days });
const COMFORT = { modus: "Komfort", temperatur: 21.5 };

describe("blocksOfWeek / weekOfBlocks: HA's days ↔ the editor's blocks", () => {
  it("joins Friday until 24:00 and Saturday from 00:00 with the same extras into one block", () => {
    const blocks = blocksOfWeek(
      week({
        friday: [{ from: "16:30:00", to: "24:00:00", data: COMFORT }],
        saturday: [{ from: "00:00:00", to: "01:00:00", data: COMFORT }],
      }),
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.start).toBe(4 * SECONDS_PER_DAY + 16.5 * HOUR);
    expect(blocks[0]!.end).toBe(5 * SECONDS_PER_DAY + HOUR);
    expect(blocks[0]!.data).toEqual(COMFORT);
  });

  it("keeps two blocks over midnight when their extras differ", () => {
    const blocks = blocksOfWeek(
      week({
        friday: [{ from: "22:00:00", to: "24:00:00", data: { modus: "a" } }],
        saturday: [{ from: "00:00:00", to: "01:00:00", data: { modus: "b" } }],
      }),
    );

    expect(blocks).toHaveLength(2);
  });

  it("keeps touching blocks on the same day as two, also with the same extras", () => {
    const blocks = blocksOfWeek(
      week({
        monday: [
          { from: "06:00:00", to: "08:00:00", data: COMFORT },
          { from: "08:00:00", to: "10:00:00", data: COMFORT },
        ],
      }),
    );

    expect(blocks).toHaveLength(2);
  });

  it("joins Sunday into Monday; the block runs past the end of the week", () => {
    const blocks = blocksOfWeek(
      week({
        sunday: [{ from: "22:00:00", to: "24:00:00" }],
        monday: [{ from: "00:00:00", to: "02:00:00" }],
      }),
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.start).toBe(6 * SECONDS_PER_DAY + 22 * HOUR);
    expect(blocks[0]!.end).toBe(SECONDS_PER_WEEK + 2 * HOUR);
    expect(weekOfBlocks(blocks).monday).toEqual([{ from: "00:00:00", to: "02:00:00" }]);
  });

  it("joins a chain of whole days, but never into a block of a whole week", () => {
    const allDay = [{ from: "00:00:00", to: "24:00:00" }];
    const blocks = blocksOfWeek(
      week({
        monday: allDay,
        tuesday: allDay,
        wednesday: allDay,
        thursday: allDay,
        friday: allDay,
        saturday: allDay,
        sunday: allDay,
      }),
    );

    expect(blocks.length).toBeGreaterThan(1);
    expect(blocks.every((block) => block.end - block.start < SECONDS_PER_WEEK)).toBe(true);
  });

  it("splits a block over midnight into two for HA, with the extras on both", () => {
    const block: ScheduleBlock = {
      id: "b1",
      start: 4 * SECONDS_PER_DAY + 16.5 * HOUR,
      end: 5 * SECONDS_PER_DAY + HOUR,
      data: COMFORT,
    };

    const result = weekOfBlocks([block]);

    expect(result.friday).toEqual([{ from: "16:30:00", to: "24:00:00", data: COMFORT }]);
    expect(result.saturday).toEqual([{ from: "00:00:00", to: "01:00:00", data: COMFORT }]);
    expect(haPartsOf(block).map((part) => part.day)).toEqual(["friday", "saturday"]);
  });

  it("sorts each day by the start, whatever order the blocks have", () => {
    const blocks: ScheduleBlock[] = [
      { id: "b1", start: 10 * HOUR, end: 11 * HOUR, data: {} },
      { id: "b2", start: 6 * HOUR, end: 7 * HOUR, data: {} },
    ];

    expect(weekOfBlocks(blocks).monday.map((block) => block.from)).toEqual([
      "06:00:00",
      "10:00:00",
    ]);
  });
});

describe("round trip HA → editor → HA without a change", () => {
  const cases: Record<string, HaScheduleWeek> = {
    "seconds stay": week({
      monday: [
        { from: "06:00:30", to: "07:15:45" },
        { from: "22:00:00", to: "24:00:00" },
      ],
    }),
    "a block over midnight with extras": week({
      friday: [{ from: "16:30:00", to: "24:00:00", data: COMFORT }],
      saturday: [
        { from: "00:00:00", to: "01:00:00", data: COMFORT },
        { from: "08:00:00", to: "23:00:00", data: COMFORT },
      ],
    }),
    "Mo–Fr with a different Wednesday": week({
      monday: [{ from: "06:00:00", to: "08:00:00" }],
      tuesday: [{ from: "06:00:00", to: "08:00:00" }],
      wednesday: [{ from: "08:00:00", to: "16:30:00", data: { modus: "Homeoffice", eco: true } }],
      thursday: [{ from: "06:00:00", to: "08:00:00" }],
      friday: [{ from: "06:00:00", to: "08:00:00" }],
    }),
    "touching on one day": week({
      sunday: [
        { from: "00:00:00", to: "12:00:00" },
        { from: "12:00:00", to: "24:00:00" },
      ],
    }),
    "the whole week": week({
      monday: [{ from: "00:00:00", to: "24:00:00" }],
      tuesday: [{ from: "00:00:00", to: "24:00:00" }],
      wednesday: [{ from: "00:00:00", to: "24:00:00" }],
      thursday: [{ from: "00:00:00", to: "24:00:00" }],
      friday: [{ from: "00:00:00", to: "24:00:00" }],
      saturday: [{ from: "00:00:00", to: "24:00:00" }],
      sunday: [{ from: "00:00:00", to: "24:00:00" }],
    }),
    empty: emptyWeek(),
  };

  it.each(Object.entries(cases))("%s", (_what, stored) => {
    expect(weekOfBlocks(blocksOfWeek(stored))).toEqual(stored);
  });
});

describe("groups: the same time and extras on several days", () => {
  const blocks = blocksOfWeek(
    week({
      monday: [{ from: "06:00:00", to: "08:00:00", data: COMFORT }],
      tuesday: [{ from: "06:00:00", to: "08:00:00", data: COMFORT }],
      wednesday: [{ from: "06:00:00", to: "08:00:00", data: { modus: "Homeoffice" } }],
      thursday: [{ from: "06:00:00", to: "08:30:00", data: COMFORT }],
      friday: [{ from: "06:00:00", to: "08:00:00", data: { temperatur: 21.5, modus: "Komfort" } }],
    }),
  );

  it("finds Monday, Tuesday and Friday (extras in another order count as the same)", () => {
    const group = groupOf(blocks, blocks[0]!);

    expect(group.map((block) => Math.floor(block.start / SECONDS_PER_DAY))).toEqual([0, 1, 4]);
    expect(dataSignature(COMFORT)).toBe(dataSignature({ temperatur: 21.5, modus: "Komfort" }));
  });

  it("leaves a day out when the length or the extras differ", () => {
    expect(groupOf(blocks, blocks[2]!)).toHaveLength(1);
    expect(groupOf(blocks, blocks[3]!)).toHaveLength(1);
  });
});

describe("checkPlacement / applyPlacement", () => {
  const blocks: ScheduleBlock[] = [
    { id: "b1", start: 6 * HOUR, end: 8 * HOUR, data: {} },
    { id: "b2", start: 10 * HOUR, end: 12 * HOUR, data: {} },
  ];

  it("allows touching and refuses overlapping, naming the block hit", () => {
    expect(checkPlacement(blocks, [{ ...blocks[0]!, end: 10 * HOUR }]).isOk).toBe(true);
    const check = checkPlacement(blocks, [{ ...blocks[0]!, end: 11 * HOUR }]);
    expect(check).toMatchObject({ isOk: false, reason: "overlap" });
    expect(check.isOk === false && check.reason === "overlap" && check.hit.id).toBe("b2");
  });

  it("refuses a block that ends before it starts or lasts a week", () => {
    expect(checkPlacement(blocks, [{ ...blocks[0]!, end: 6 * HOUR }])).toMatchObject({
      reason: "order",
    });
    expect(
      checkPlacement([], [{ id: "x", start: 0, end: SECONDS_PER_WEEK, data: {} }]),
    ).toMatchObject({ reason: "tooLong" });
  });

  it("sees an overlap across the end of the week", () => {
    const sundayNight: ScheduleBlock = {
      id: "b3",
      start: 6 * SECONDS_PER_DAY + 23 * HOUR,
      end: SECONDS_PER_WEEK + 7 * HOUR,
      data: {},
    };

    expect(checkPlacement(blocks, [sundayNight])).toMatchObject({ isOk: false, reason: "overlap" });
  });

  it("moves a block before Monday back to Sunday, and adds new ones", () => {
    const moved = applyPlacement(blocks, [
      { ...blocks[0]!, start: -HOUR, end: HOUR },
      { id: "b9", start: 20 * HOUR, end: 21 * HOUR, data: {} },
    ]);

    expect(moved.map((block) => block.id)).toEqual(["b2", "b9", "b1"]);
    expect(moved[2]!.start).toBe(SECONDS_PER_WEEK - HOUR);
    expect(moved[2]!.end).toBe(SECONDS_PER_WEEK + HOUR);
    expect(piecesOf(moved[2]!).map((piece) => piece.day)).toEqual([6, 0]);
  });

  it("gives a new block an id no other has", () => {
    expect(nextBlockId(blocks)).toBe("b3");
    expect(nextBlockId([])).toBe("b1");
  });
});

describe("runningAt / nextStartAfter: on until … from the whole block", () => {
  const blocks = blocksOfWeek(
    week({
      friday: [{ from: "16:30:00", to: "24:00:00" }],
      saturday: [{ from: "00:00:00", to: "01:00:00" }],
      sunday: [{ from: "23:00:00", to: "24:00:00" }],
      monday: [{ from: "00:00:00", to: "02:00:00" }],
    }),
  );

  it("finds the block over midnight on both days", () => {
    expect(runningAt(blocks, 4 * SECONDS_PER_DAY + 23 * HOUR)?.end).toBe(
      5 * SECONDS_PER_DAY + HOUR,
    );
    expect(runningAt(blocks, 5 * SECONDS_PER_DAY + HOUR / 2)?.end).toBe(5 * SECONDS_PER_DAY + HOUR);
  });

  it("finds the block from Sunday into Monday on Monday morning", () => {
    expect(runningAt(blocks, HOUR)?.start).toBe(6 * SECONDS_PER_DAY + 23 * HOUR);
    expect(runningAt(blocks, 3 * HOUR)).toBeNull();
  });

  it("names the next start, also in the next week", () => {
    expect(nextStartAfter(blocks, 3 * HOUR)).toBe(4 * SECONDS_PER_DAY + 16.5 * HOUR);
    expect(nextStartAfter(blocks, 6 * SECONDS_PER_DAY + 23.5 * HOUR)).toBe(
      SECONDS_PER_WEEK + 4 * SECONDS_PER_DAY + 16.5 * HOUR,
    );
    expect(nextStartAfter([], 0)).toBeNull();
  });
});
