import { describe, expect, it } from "vitest";
import { ref } from "vue";

import { SCHEDULE_EDIT_SCOPE, type ScheduleEditScope } from "@/constants/schedules";
import { emptyWeek, type HaScheduleWeek } from "@/core/schedules/scheduleFormat";

import { parseNumber, useScheduleEditor } from "../useScheduleEditor";

const HOUR = 3600;
const DAY = 24 * HOUR;
const COMFORT = { mode: "Comfort", temperature: 21.5 };

/** Mo–Fr 06:00–08:00 Comfort, Fri 16:30 – Sat 01:00 Comfort, Wed 12:00–13:00 without extras. */
function week(): HaScheduleWeek {
  const morning = { from: "06:00:00", to: "08:00:00", data: COMFORT };
  return {
    ...emptyWeek(),
    monday: [morning],
    tuesday: [morning],
    wednesday: [morning, { from: "12:00:00", to: "13:00:00" }],
    thursday: [morning],
    friday: [morning, { from: "16:30:00", to: "24:00:00", data: COMFORT }],
    saturday: [{ from: "00:00:00", to: "01:00:00", data: COMFORT }],
  };
}

function setup(scope: ScheduleEditScope = SCHEDULE_EDIT_SCOPE.all, stored = week()) {
  const scopeRef = ref<ScheduleEditScope>(scope);
  const editor = useScheduleEditor({ scope: scopeRef });
  editor.load(stored);
  const at = (day: number, hour: number) =>
    editor.blocks.value.find((block) => block.start === day * DAY + hour * HOUR);
  const idAt = (day: number, hour: number): string => {
    const block = at(day, hour);
    if (!block) throw new Error(`No block on day ${day} at ${hour}`);
    return block.id;
  };
  return { editor, scope: scopeRef, at, idAt };
}

describe("useScheduleEditor: reading and writing HA's week", () => {
  it("gives back exactly what it read when nothing changes, the block over midnight split again", () => {
    const { editor } = setup();

    expect(JSON.stringify(editor.week.value)).toBe(JSON.stringify(week()));
    expect(editor.blocks.value.find((block) => block.start === 4 * DAY + 16.5 * HOUR)?.end).toBe(
      5 * DAY + HOUR,
    );
  });

  it("keeps seconds HA has", () => {
    const stored = { ...emptyWeek(), monday: [{ from: "06:00:30", to: "07:15:45" }] };
    const { editor } = setup(SCHEDULE_EDIT_SCOPE.all, stored);

    expect(editor.week.value).toEqual(stored);
  });
});

describe("useScheduleEditor: choosing", () => {
  it("chooses the group (same time, same extras) in 'all', only the block in 'one'", () => {
    const { editor, idAt, scope } = setup();
    editor.select(idAt(0, 6));

    expect(editor.targets.value).toHaveLength(5);
    scope.value = SCHEDULE_EDIT_SCOPE.one;
    expect(editor.targets.value.map((block) => block.id)).toEqual([idAt(0, 6)]);
    expect(editor.group.value).toHaveLength(5);
  });
});

describe("useScheduleEditor: dragging", () => {
  it("moves the whole group by 15-minute steps", () => {
    const { editor, idAt, at } = setup();
    editor.press({ id: idAt(0, 6), point: { row: 0, at: 7 * HOUR } });
    editor.move({ row: 0, at: 7.5 * HOUR + 100 });

    expect(editor.drag.value?.check.isOk).toBe(true);
    editor.release();
    expect(at(0, 6.5)?.end).toBe(8.5 * HOUR);
    expect(at(4, 6.5)?.data).toEqual(COMFORT);
  });

  it("drags the end into the next row: over midnight", () => {
    const { editor, idAt, at, scope } = setup();
    scope.value = SCHEDULE_EDIT_SCOPE.one;
    editor.press({ id: idAt(2, 12), edge: "end", point: { row: 2, at: 13 * HOUR } });
    editor.move({ row: 3, at: 2 * HOUR });
    editor.release();

    expect(at(2, 12)?.end).toBe(3 * DAY + 2 * HOUR);
    expect(editor.week.value.thursday[0]).toEqual({ from: "00:00:00", to: "02:00:00" });
  });

  it("refuses a drop onto another block and changes nothing", () => {
    const { editor, idAt } = setup(SCHEDULE_EDIT_SCOPE.one);
    const before = JSON.stringify(editor.week.value);
    editor.press({ id: idAt(2, 12), point: { row: 2, at: 12.5 * HOUR } });
    editor.move({ row: 2, at: 7 * HOUR });

    expect(editor.drag.value?.check).toMatchObject({ isOk: false, reason: "overlap" });
    editor.release();
    expect(JSON.stringify(editor.week.value)).toBe(before);
  });

  it("draws a new block over several rows, one per day", () => {
    const { editor } = setup();
    editor.press({ id: null, point: { row: 0, at: 18 * HOUR } });
    editor.move({ row: 2, at: 20 * HOUR });
    editor.release();

    expect(editor.week.value.monday).toContainEqual({ from: "18:00:00", to: "20:00:00" });
    expect(editor.week.value.wednesday).toContainEqual({ from: "18:00:00", to: "20:00:00" });
    expect(editor.targets.value).toHaveLength(3);
  });

  it("adds an hour on a click on a free spot, and says why when none fits", () => {
    const { editor } = setup();
    editor.press({ id: null, point: { row: 6, at: 10 * HOUR } });
    editor.release();
    expect(editor.week.value.sunday).toEqual([{ from: "10:00:00", to: "11:00:00" }]);

    editor.press({ id: null, point: { row: 0, at: 5.5 * HOUR } });
    editor.release();
    expect(editor.problem.value).toMatchObject({ code: "noHour" });
    expect(editor.selected.value).toBeNull();
  });

  it("puts everything back on cancel (Escape, right click)", () => {
    const { editor, idAt } = setup();
    const before = JSON.stringify(editor.week.value);
    editor.press({ id: idAt(0, 6), point: { row: 0, at: 7 * HOUR } });
    editor.move({ row: 6, at: 15 * HOUR });
    editor.cancel();
    editor.release();

    expect(editor.drag.value).toBeNull();
    expect(JSON.stringify(editor.week.value)).toBe(before);
  });
});

describe("useScheduleEditor: keys, buttons, typing", () => {
  it("moves by arrow keys: both ends, only the end, a whole day", () => {
    const { editor, idAt, at } = setup(SCHEDULE_EDIT_SCOPE.one);
    editor.select(idAt(2, 12));
    editor.nudge({ edge: "both", step: 1 });
    expect(at(2, 12.25)?.end).toBe(2 * DAY + 13.25 * HOUR);

    editor.nudge({ edge: "end", step: -1 });
    expect(at(2, 12.25)?.end).toBe(2 * DAY + 13 * HOUR);

    editor.moveDays(1);
    expect(at(3, 12.25)).toBeDefined();
  });

  it("takes a typed Bis before Von as over midnight, refuses Von after Bis", () => {
    const { editor, idAt, at } = setup(SCHEDULE_EDIT_SCOPE.one);
    editor.select(idAt(2, 12));
    editor.setTime("end", 1 * HOUR);
    expect(at(2, 12)?.end).toBe(3 * DAY + HOUR);

    editor.setTime("start", null);
    expect(editor.problem.value).toEqual({ code: "badTime", field: "start" });
  });

  it("refuses a Von after the Bis of the same day", () => {
    const { editor, idAt, at } = setup(SCHEDULE_EDIT_SCOPE.one);
    editor.select(idAt(2, 12));
    editor.setTime("start", 14 * HOUR);

    expect(editor.problem.value).toEqual({ code: "startAfterEnd", field: "start" });
    expect(at(2, 12)).toBeDefined();
  });

  it("deletes the group, or in 'one' only the block", () => {
    const { editor, idAt, scope } = setup(SCHEDULE_EDIT_SCOPE.one);
    editor.select(idAt(0, 6));
    editor.removeSelected();
    expect(editor.week.value.monday).toEqual([]);
    expect(editor.week.value.tuesday).toHaveLength(1);

    scope.value = SCHEDULE_EDIT_SCOPE.all;
    editor.select(idAt(1, 6));
    editor.removeSelected();
    expect(editor.week.value.friday).toHaveLength(1);
  });
});

describe("useScheduleEditor: days", () => {
  it("says per day: on, the same time elsewhere ('one'), free, or blocked", () => {
    const { editor, idAt, scope } = setup();
    editor.select(idAt(2, 12));
    expect(editor.dayState(2)).toBe("on");
    expect(editor.dayState(0)).toBe("free");

    editor.select(idAt(0, 6));
    scope.value = SCHEDULE_EDIT_SCOPE.one;
    expect(editor.dayState(1)).toBe("twin");
    expect(editor.dayState(5)).toBe("free");
  });

  it("copies to a free day, takes a day out, chooses the twin in 'one'", () => {
    const { editor, idAt, scope } = setup();
    editor.select(idAt(0, 6));
    editor.toggleDay(6);
    expect(editor.week.value.sunday).toEqual([{ from: "06:00:00", to: "08:00:00", data: COMFORT }]);
    expect(editor.targets.value).toHaveLength(6);

    editor.toggleDay(6);
    expect(editor.week.value.sunday).toEqual([]);

    scope.value = SCHEDULE_EDIT_SCOPE.one;
    editor.toggleDay(3);
    expect(editor.selected.value?.start).toBe(3 * DAY + 6 * HOUR);
  });

  it("names the day that is not free", () => {
    const stored = {
      ...emptyWeek(),
      monday: [{ from: "06:00:00", to: "08:00:00" }],
      tuesday: [{ from: "07:00:00", to: "09:00:00" }],
    };
    const { editor, idAt } = setup(SCHEDULE_EDIT_SCOPE.all, stored);
    editor.select(idAt(0, 6));

    expect(editor.dayState(1)).toBe("blocked");
    editor.toggleDay(1);
    expect(editor.problem.value).toMatchObject({ code: "dayNotFree", day: 1 });
    expect(editor.week.value).toEqual(stored);
  });
});

describe("useScheduleEditor: extras", () => {
  it("adds, renames and sets values on every target", () => {
    const { editor, idAt } = setup();
    editor.select(idAt(0, 6));
    const key = editor.addExtra({ name: "mode", fallback: "value" });

    expect(key).toBe("value_2");
    editor.renameExtra("value_2", "room");
    editor.setExtraValue("room", "bath");
    expect(editor.week.value.friday[0]!.data).toEqual({ ...COMFORT, room: "bath" });
  });

  it("refuses bad, reserved and doubled names", () => {
    const { editor, idAt } = setup();
    editor.select(idAt(0, 6));

    editor.renameExtra("mode", "Mode X");
    expect(editor.problem.value).toEqual({ code: "extraKey", key: "Mode X" });
    editor.renameExtra("mode", "icon");
    expect(editor.problem.value).toEqual({ code: "extraReserved", key: "icon" });
    editor.renameExtra("mode", "temperature");
    expect(editor.problem.value).toEqual({ code: "extraTaken", key: "temperature" });
    expect(editor.selected.value?.data).toEqual(COMFORT);

    // Typed back to the name it has: the refusal goes
    editor.renameExtra("mode", "mode");
    expect(editor.problem.value).toBeNull();
  });

  it("takes names like constructor that only the object prototype has (R2-F2)", () => {
    const { editor, idAt } = setup();
    editor.select(idAt(0, 6));

    editor.renameExtra("mode", "constructor");
    expect(editor.problem.value).toBeNull();
    editor.setExtraValue("constructor", "eco");
    editor.setExtraKind("constructor", "text", { yes: "ja", no: "nein" });
    expect(editor.addExtra({ name: "toString", fallback: "value" })).toBe("toString");
    expect(editor.week.value.friday[0]!.data).toMatchObject({ constructor: "eco", toString: "" });
  });

  it("keeps a name HA already has, even when it breaks the rules", () => {
    const stored = {
      ...emptyWeek(),
      monday: [{ from: "06:00:00", to: "07:00:00", data: { "Mode X": "a" } }],
    };
    const { editor, idAt } = setup(SCHEDULE_EDIT_SCOPE.all, stored);
    editor.select(idAt(0, 6));
    editor.setExtraValue("Mode X", "b");
    editor.renameExtra("Mode X", "mode");
    editor.renameExtra("mode", "Mode X");

    expect(editor.problem.value).toBeNull();
    expect(editor.week.value.monday[0]!.data).toEqual({ "Mode X": "b" });
  });

  it("reads numbers with comma or dot and changes the kind", () => {
    const { editor, idAt } = setup();
    editor.select(idAt(0, 6));
    editor.setExtraValue("temperature", "22,5");
    expect(editor.selected.value?.data.temperature).toBe(22.5);

    editor.setExtraValue("temperature", "warm");
    expect(editor.problem.value).toEqual({ code: "extraNumber", key: "temperature" });

    const words = { yes: "yes", no: "no" };
    editor.setExtraKind("temperature", "text", words);
    expect(editor.selected.value?.data.temperature).toBe("22.5");
    editor.setExtraKind("mode", "bool", words);
    expect(editor.selected.value?.data.mode).toBe(false);
    editor.setExtraKind("mode", "text", words);
    expect(editor.selected.value?.data.mode).toBe("no");
  });

  it("refuses a text longer than HA's limit and more extras than allowed", () => {
    const { editor, idAt } = setup();
    editor.select(idAt(2, 12));
    editor.addExtra({ name: "note", fallback: "note" });
    editor.setExtraValue("note", "x".repeat(256));
    expect(editor.problem.value).toEqual({ code: "extraText", key: "note" });

    for (let index = 0; index < 25; index++) editor.addExtra({ name: "v", fallback: "v" });
    expect(Object.keys(editor.selected.value?.data ?? {})).toHaveLength(20);
    expect(editor.problem.value).toEqual({ code: "tooManyExtras" });
  });
});

describe("parseNumber", () => {
  it("takes comma and dot, refuses anything else", () => {
    expect(parseNumber("21,5")).toBe(21.5);
    expect(parseNumber(" -3 ")).toBe(-3);
    expect(parseNumber(".5")).toBe(0.5);
    expect(parseNumber("1.000,5")).toBeNull();
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("12a")).toBeNull();
  });
});
