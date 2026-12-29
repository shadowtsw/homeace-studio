import { describe, expect, it } from "vitest";

import type {
  CounterHelperValue,
  DatetimeHelperValue,
  NumberHelperValue,
  TextHelperValue,
  TimerHelperValue,
} from "@/core/helpers/helperValue";

import { checkDraft, checkTimerStart, shownTime } from "../helperValueForm";

const number: NumberHelperValue = {
  kind: "input_number",
  isAvailable: true,
  now: 20,
  min: 15,
  max: 25,
  step: 0.5,
  unit: "°C",
  initial: null,
};
const text: TextHelperValue = {
  kind: "input_text",
  isAvailable: true,
  now: "hallo",
  min: 0,
  max: 10,
  pattern: null,
  isSecret: false,
};
const datetime: DatetimeHelperValue = {
  kind: "input_datetime",
  isAvailable: true,
  hasDate: false,
  hasTime: true,
  date: null,
  time: "07:30:00",
};
const counter: CounterHelperValue = {
  kind: "counter",
  isAvailable: true,
  now: 4,
  initial: 0,
  step: 2,
  min: 0,
  max: 10,
};
const timer: TimerHelperValue = {
  kind: "timer",
  isAvailable: true,
  now: "idle",
  duration: "0:05:00",
};

describe("checkDraft", () => {
  it("says an untouched field is already so", () => {
    for (const current of [number, text, datetime, counter]) {
      expect(checkDraft({ current, draft: {} })).toEqual({ state: "same" });
    }
  });

  it("sends a number as a number and names what is wrong with it", () => {
    const of = (value: string) => checkDraft({ current: number, draft: { value } });
    expect(of("20.5")).toEqual({ state: "ok", value: 20.5 });
    expect(of("20.0")).toEqual({ state: "same" });
    expect(of("")).toEqual({ state: "empty" });
    expect(of("30")).toEqual({ state: "problem", code: "aboveMax", limit: 25 });
    // HA takes a number between two steps, so HomeAce does too
    expect(of("20.3")).toEqual({ state: "ok", value: 20.3 });
  });

  it("takes a counter only in its steps", () => {
    const of = (value: string) => checkDraft({ current: counter, draft: { value } });
    expect(of("6")).toEqual({ state: "ok", value: 6 });
    expect(of("5")).toMatchObject({ state: "problem", code: "offStep" });
  });

  it("can set a text to empty, but not when HA knows no text and nothing was typed", () => {
    expect(checkDraft({ current: text, draft: { value: "" } })).toEqual({
      state: "ok",
      value: "",
    });
    expect(checkDraft({ current: { ...text, now: null }, draft: {} })).toEqual({ state: "empty" });
  });

  it("holds a text back that does not match the pattern, open or hidden", () => {
    for (const isSecret of [false, true]) {
      const current = { ...text, pattern: "[0-9]+", isSecret };
      expect(checkDraft({ current, draft: { value: "abc" } })).toEqual({
        state: "problem",
        code: "pattern",
      });
    }
  });

  it("lets HA decide about an unreadable pattern only for an open text", () => {
    const current = { ...text, pattern: "(?i)abc" };
    expect(checkDraft({ current, draft: { value: "abc" } })).toEqual({ state: "ok", value: "abc" });
    expect(
      checkDraft({ current: { ...current, isSecret: true }, draft: { value: "abc" } }),
    ).toEqual({ state: "problem", code: "patternUnreadable" });
  });

  it("sends only the parts a date and time helper has", () => {
    expect(checkDraft({ current: datetime, draft: { time: "08:00" } })).toEqual({
      state: "ok",
      value: { time: "08:00" },
    });
    expect(checkDraft({ current: datetime, draft: { time: "07:30" } })).toEqual({ state: "same" });
    expect(checkDraft({ current: datetime, draft: { time: "" } })).toEqual({ state: "empty" });
    expect(shownTime("07:30:15")).toBe("07:30:15");
  });
});

describe("checkTimerStart", () => {
  const of = (duration?: string) => checkTimerStart({ current: timer, draft: { duration } });

  it("sends a duration only when it is another length", () => {
    expect(of()).toEqual({ state: "ok", value: undefined });
    expect(of("00:05:00")).toEqual({ state: "ok", value: undefined });
    expect(of("00:01:00")).toEqual({ state: "ok", value: "00:01:00" });
  });

  it("does not start with no time at all", () => {
    expect(of("00:00:00")).toMatchObject({ state: "problem", code: "duration" });
  });
});
