import { describe, expect, it } from "vitest";

import type { ScheduleBlock } from "@/core/schedules/scheduleBlocks";
import type { ScheduleEditorProblem } from "@/composables/schedules/useScheduleEditor";

import {
  dataText,
  dayLong,
  dayShort,
  durationText,
  endText,
  momentText,
  problemText,
  rangeText,
  startText,
  timesText,
  valueText,
  type Translate,
} from "../scheduleText";

const HOUR = 3600;
const DAY = 86_400;

/** A stand-in for vue-i18n: the key and its parameters, readable. */
const t: Translate = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key);

const block = (start: number, end: number): ScheduleBlock => ({ id: "b1", start, end, data: {} });

describe("day names", () => {
  it("names Monday as day 0", () => {
    expect(dayShort(t, 0)).toBe("schedule.daysShort.monday");
    expect(dayLong(t, 6)).toBe("schedule.days.sunday");
  });

  it("wraps days past the week and before it", () => {
    expect(dayShort(t, 7)).toBe("schedule.daysShort.monday");
    expect(dayShort(t, -1)).toBe("schedule.daysShort.sunday");
    expect(dayLong(t, 15)).toBe("schedule.days.tuesday");
  });
});

describe("times", () => {
  it("writes the start and the end of a block on its day", () => {
    const morning = block(6 * HOUR + 1800, 8 * HOUR);
    expect(startText(morning)).toBe("06:30");
    expect(endText(morning)).toBe("08:00");
    expect(timesText(morning)).toBe("06:30–08:00");
  });

  it("writes an end at midnight as 24:00, a start at midnight as 00:00", () => {
    expect(endText({ end: DAY })).toBe("24:00");
    expect(endText({ end: 7 * DAY })).toBe("24:00");
    expect(startText({ start: DAY })).toBe("00:00");
  });

  it("keeps the seconds HA has", () => {
    expect(startText({ start: 6 * HOUR + 15 })).toBe("06:00:15");
  });
});

describe("rangeText", () => {
  it("names one day for a block inside a day", () => {
    expect(rangeText(t, block(6 * HOUR, 8 * HOUR))).toBe(
      'schedule.range {"day":"schedule.daysShort.monday","from":"06:00","to":"08:00"}',
    );
  });

  it("names both days for a block over midnight", () => {
    expect(rangeText(t, block(4 * DAY + 16 * HOUR + 1800, 5 * DAY + HOUR))).toBe(
      'schedule.rangeDays {"fromDay":"schedule.daysShort.friday","from":"16:30",' +
        '"toDay":"schedule.daysShort.saturday","to":"01:00"}',
    );
  });

  it("counts an end at 24:00 to the day it closes", () => {
    expect(rangeText(t, block(22 * HOUR, DAY))).toContain('"day":"schedule.daysShort.monday"');
  });
});

describe("durationText", () => {
  it("gives hours and minutes, leaving out a zero", () => {
    expect(durationText(t, 2 * HOUR + 30 * 60)).toBe(
      'schedule.hours {"count":2} schedule.minutes {"count":30}',
    );
    expect(durationText(t, 3 * HOUR)).toBe('schedule.hours {"count":3}');
    expect(durationText(t, 45 * 60)).toBe('schedule.minutes {"count":45}');
  });

  it("rounds the seconds to minutes and gives nothing for nothing", () => {
    expect(durationText(t, 89)).toBe('schedule.minutes {"count":1}');
    expect(durationText(t, 0)).toBe("");
  });
});

describe("valueText and dataText", () => {
  it("says yes and no in words", () => {
    expect(valueText({ t, locale: "de", value: true })).toBe("schedule.extras.yes");
    expect(valueText({ t, locale: "de", value: false })).toBe("schedule.extras.no");
  });

  it("writes numbers in the UI language", () => {
    expect(valueText({ t, locale: "de", value: 21.5 })).toBe("21,5");
    expect(valueText({ t, locale: "en", value: 21.5 })).toBe("21.5");
  });

  it("writes other values as they are", () => {
    expect(valueText({ t, locale: "de", value: "Komfort" })).toBe("Komfort");
  });

  it("joins the extras with a dot", () => {
    expect(dataText({ t, locale: "de", data: { modus: "Komfort", temperatur: 21.5 } })).toBe(
      "modus: Komfort · temperatur: 21,5",
    );
    expect(dataText({ t, locale: "de", data: {} })).toBe("");
  });
});

describe("problemText", () => {
  const max = { blocks: 40, extras: 5 };
  const hit = block(6 * HOUR, 8 * HOUR);
  const problem = (
    extra: Partial<ScheduleEditorProblem> & { code: ScheduleEditorProblem["code"] },
  ) => extra as ScheduleEditorProblem;

  it("names the block it ran into for an overlap", () => {
    expect(problemText({ t, max, problem: problem({ code: "overlap", hit }) })).toBe(
      `schedule.why.overlap {"range":${JSON.stringify(rangeText(t, hit))}}`,
    );
  });

  it("gives the limit for too many blocks and too many extras", () => {
    expect(problemText({ t, max, problem: problem({ code: "tooManyBlocks" }) })).toContain(
      '"max":40',
    );
    expect(problemText({ t, max, problem: problem({ code: "tooManyExtras" }) })).toContain(
      '"max":5',
    );
  });

  it("gives the key an extra's problem is about", () => {
    expect(
      problemText({ t, max, problem: problem({ code: "extraTaken", key: "modus" }) }),
    ).toContain('"key":"modus"');
  });

  it("says why no hour is free: an overlap when there is a hit, else too many blocks", () => {
    expect(problemText({ t, max, problem: problem({ code: "noHour", hit }) })).toContain(
      "schedule.why.overlap",
    );
    expect(problemText({ t, max, problem: problem({ code: "noHour" }) })).toContain(
      "schedule.why.tooManyBlocks",
    );
  });

  it("names the day for a day that is not free", () => {
    const text = problemText({ t, max, problem: problem({ code: "dayNotFree", day: 2 }) });
    expect(text).toContain('"day":"schedule.daysShort.wednesday"');
    expect(text).toContain("schedule.why.tooManyBlocks");
  });
});

describe("momentText", () => {
  it("names the day and time of a start", () => {
    expect(momentText(t, 4 * DAY + 16 * HOUR + 1800)).toBe("schedule.daysShort.friday 16:30");
  });

  it("names the day an end falls on, midnight as 24:00 of the day before", () => {
    expect(momentText(t, 5 * DAY + HOUR, true)).toBe("schedule.daysShort.saturday 01:00");
    expect(momentText(t, 5 * DAY, true)).toBe("schedule.daysShort.friday 24:00");
  });
});
