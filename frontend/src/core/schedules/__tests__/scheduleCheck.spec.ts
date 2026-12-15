// Copied from core/schedules/__tests__/scheduleCheck.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { dataProblem, keptOf, readScheduleWeek, SCHEDULE_PROBLEM } from "../scheduleCheck";
import { emptyWeek, SCHEDULE_MAX_BLOCKS_PER_DAY, SCHEDULE_MAX_DATA_KEYS } from "../scheduleFormat";
import { parseTypedTime, secondsOfTime, shownTime, timeOfSeconds } from "../scheduleTime";

const block = (from: string, to: string, data?: Record<string, unknown>) => ({
  from,
  to,
  ...(data ? { data } : {}),
});

describe("readScheduleWeek: the strict check before HA", () => {
  it("builds a fresh week: every day, times as HH:MM:SS, sorted by the start", () => {
    const result = readScheduleWeek({
      monday: [block("10:00", "11:00"), block("06:00:30", "07:15:45", { modus: "a", eco: true })],
      friday: [block("22:00", "24:00")],
    });

    expect(result.problem).toBeUndefined();
    expect(result.week).toEqual({
      ...emptyWeek(),
      monday: [
        { from: "06:00:30", to: "07:15:45", data: { modus: "a", eco: true } },
        { from: "10:00:00", to: "11:00:00" },
      ],
      friday: [{ from: "22:00:00", to: "24:00:00" }],
    });
  });

  it("takes an empty week and touching blocks", () => {
    expect(readScheduleWeek({}).week).toEqual(emptyWeek());
    expect(
      readScheduleWeek({ monday: [block("06:00", "08:00"), block("08:00", "09:00")] }).week,
    ).toBeDefined();
  });

  const refused: [string, unknown, Record<string, unknown>][] = [
    ["not an object", [], { code: SCHEDULE_PROBLEM.shape }],
    ["an unknown day", { montag: [] }, { code: SCHEDULE_PROBLEM.shape }],
    ["a day that is no list", { monday: {} }, { code: SCHEDULE_PROBLEM.shape, day: "monday" }],
    [
      "a block that is no object",
      { monday: ["06:00"] },
      { code: SCHEDULE_PROBLEM.shape, index: 0 },
    ],
    [
      "a field HA does not know",
      { monday: [{ from: "06:00", to: "08:00", id: 1 }] },
      { code: SCHEDULE_PROBLEM.shape },
    ],
    ["25:00", { monday: [block("06:00", "25:00")] }, { code: SCHEDULE_PROBLEM.time }],
    ["24:00 as a start", { monday: [block("24:00", "24:00")] }, { code: SCHEDULE_PROBLEM.time }],
    ["24:30 as an end", { monday: [block("23:00", "24:30")] }, { code: SCHEDULE_PROBLEM.time }],
    ["one digit", { monday: [block("6:00", "08:00")] }, { code: SCHEDULE_PROBLEM.time }],
    ["a number", { monday: [{ from: 6, to: "08:00" }] }, { code: SCHEDULE_PROBLEM.time }],
    ["From equal To", { monday: [block("06:00", "06:00")] }, { code: SCHEDULE_PROBLEM.order }],
    ["From after To", { monday: [block("08:00", "06:00")] }, { code: SCHEDULE_PROBLEM.order }],
    [
      "an overlap",
      { tuesday: [block("06:00", "08:00"), block("07:00", "09:00")] },
      { code: SCHEDULE_PROBLEM.overlap, day: "tuesday", index: 1 },
    ],
    [
      "too many blocks",
      {
        monday: Array.from({ length: SCHEDULE_MAX_BLOCKS_PER_DAY + 1 }, () =>
          block("06:00", "07:00"),
        ),
      },
      { code: SCHEDULE_PROBLEM.tooManyBlocks },
    ],
    [
      "too many extras",
      {
        monday: [
          block(
            "06:00",
            "07:00",
            Object.fromEntries(
              Array.from({ length: SCHEDULE_MAX_DATA_KEYS + 1 }, (_, n) => [`k${n}`, n]),
            ),
          ),
        ],
      },
      { code: SCHEDULE_PROBLEM.tooManyData },
    ],
    [
      "extras no object",
      { monday: [{ ...block("06:00", "07:00"), data: [] }] },
      { code: SCHEDULE_PROBLEM.shape },
    ],
    [
      "an upper-case name",
      { monday: [block("06:00", "07:00", { Modus: "a" })] },
      { code: SCHEDULE_PROBLEM.dataKey, key: "Modus" },
    ],
    [
      "a name with a space",
      { monday: [block("06:00", "07:00", { "mode x": "a" })] },
      { code: SCHEDULE_PROBLEM.dataKey },
    ],
    [
      "an empty name",
      { monday: [block("06:00", "07:00", { "": "a" })] },
      { code: SCHEDULE_PROBLEM.dataKey },
    ],
    [
      "a name starting with a digit",
      { monday: [block("06:00", "07:00", { "1a": "a" })] },
      { code: SCHEDULE_PROBLEM.dataKey },
    ],
    [
      "a name of 51",
      { monday: [block("06:00", "07:00", { ["a".repeat(51)]: "a" })] },
      { code: SCHEDULE_PROBLEM.dataKey },
    ],
    [
      "icon",
      { monday: [block("06:00", "07:00", { icon: "mdi:skull" })] },
      { code: SCHEDULE_PROBLEM.dataKeyReserved },
    ],
    [
      "friendly_name",
      { monday: [block("06:00", "07:00", { friendly_name: "x" })] },
      { code: SCHEDULE_PROBLEM.dataKeyReserved },
    ],
    [
      "next_event",
      { monday: [block("06:00", "07:00", { next_event: "x" })] },
      { code: SCHEDULE_PROBLEM.dataKeyReserved },
    ],
    [
      "editable",
      { monday: [block("06:00", "07:00", { editable: false })] },
      { code: SCHEDULE_PROBLEM.dataKeyReserved },
    ],
    [
      "a list value",
      { monday: [block("06:00", "07:00", { a: [1] })] },
      { code: SCHEDULE_PROBLEM.dataValue },
    ],
    [
      "null",
      { monday: [block("06:00", "07:00", { a: null })] },
      { code: SCHEDULE_PROBLEM.dataValue },
    ],
    [
      "an object value",
      { monday: [block("06:00", "07:00", { a: { b: 1 } })] },
      { code: SCHEDULE_PROBLEM.dataValue },
    ],
    [
      "a text of 256",
      { monday: [block("06:00", "07:00", { a: "x".repeat(256) })] },
      { code: SCHEDULE_PROBLEM.dataText },
    ],
  ];

  for (const [what, raw, problem] of refused) {
    it(`refuses ${what}`, () => {
      expect(readScheduleWeek(raw).problem).toMatchObject(problem);
    });
  }

  it("refuses __proto__ as a name, even when HA has it", () => {
    const raw = JSON.parse('{"monday":[{"from":"06:00","to":"07:00","data":{"__proto__":"x"}}]}');

    expect(readScheduleWeek(raw, keptOf(raw)).problem).toMatchObject({
      code: SCHEDULE_PROBLEM.dataKey,
    });
  });

  it("keeps names and long texts HA has already, unchanged", () => {
    const stored = {
      monday: [block("06:00:00", "07:00:00", { "Mode X": "y".repeat(300), icon: "mdi:fire" })],
    };
    const kept = keptOf(stored);

    expect(readScheduleWeek(stored, kept).week?.monday[0]!.data).toEqual(stored.monday[0]!.data);
    // a new long text under the same name is still too long
    expect(
      readScheduleWeek({ monday: [block("06:00", "07:00", { "Mode X": "z".repeat(300) })] }, kept)
        .problem,
    ).toMatchObject({ code: SCHEDULE_PROBLEM.dataText });
  });

  it("refuses an infinite number like any value HA cannot store", () => {
    expect(dataProblem({ key: "a", value: Number.POSITIVE_INFINITY })).toBe(
      SCHEDULE_PROBLEM.dataValue,
    );
    expect(dataProblem({ key: "a", value: 21.5 })).toBeNull();
    expect(dataProblem({ key: "_a1", value: false })).toBeNull();
  });
});

describe("scheduleTime", () => {
  it("reads HA's times, 24:00 only as an end", () => {
    expect(secondsOfTime("06:30", { isEnd: false })).toBe(23_400);
    expect(secondsOfTime("06:30:15", { isEnd: false })).toBe(23_415);
    expect(secondsOfTime("24:00:00", { isEnd: true })).toBe(86_400);
    expect(secondsOfTime("24:00", { isEnd: false })).toBeNull();
    expect(secondsOfTime("12:60", { isEnd: false })).toBeNull();
  });

  it("writes HA's form and shows seconds only when there are some", () => {
    expect(timeOfSeconds(86_400)).toBe("24:00:00");
    expect(shownTime(23_400)).toBe("06:30");
    expect(shownTime(23_415)).toBe("06:30:15");
  });

  it("reads what the user types", () => {
    expect(parseTypedTime("6", { isEnd: false })).toBe(21_600);
    expect(parseTypedTime("630", { isEnd: false })).toBe(23_400);
    expect(parseTypedTime("06.30", { isEnd: false })).toBe(23_400);
    expect(parseTypedTime(" 22:15 ", { isEnd: false })).toBe(80_100);
    expect(parseTypedTime("24", { isEnd: true })).toBe(86_400);
    expect(parseTypedTime("24", { isEnd: false })).toBeNull();
    expect(parseTypedTime("abc", { isEnd: false })).toBeNull();
    expect(parseTypedTime("6:3", { isEnd: false })).toBe(21_780);
  });
});
