// Copied from core/helpers/__tests__/helperValueCheck.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { readHelperValue, type HelperValueCommand, type ValueHelperKind } from "../helperValue";
import { canHelperValueCommand, checkHelperValue, isStateProblem } from "../helperValueCheck";

type Case = { state?: string; attributes: Record<string, unknown> };

/** A check against one helper: the checked input, or the problem as "code" or "code limit". */
function checker(kind: ValueHelperKind, { state = "1", attributes }: Case) {
  const current = readHelperValue({ kind, state: { state, attributes } });
  if (!current.isAvailable) throw new Error("not available");

  return (command: HelperValueCommand, value?: unknown) => {
    const result = checkHelperValue({ current, command, value });
    if (result.isOk) return result.input;
    return [result.problem.code, result.problem.limit]
      .filter((part) => part !== undefined)
      .join(" ");
  };
}

describe("canHelperValueCommand", () => {
  it("keeps the commands of the kinds apart", () => {
    expect(canHelperValueCommand({ kind: "counter", command: "increment" })).toBe(true);
    expect(canHelperValueCommand({ kind: "timer", command: "set" })).toBe(false);
    expect(canHelperValueCommand({ kind: "input_number", command: "increment" })).toBe(false);
  });
});

describe("checkHelperValue: number", () => {
  const check = checker("input_number", { attributes: { min: 0, max: 100, step: 5 } });

  it("takes numbers within the limits, also between two steps like HA", () => {
    expect([0, 7, 7.3, 100].map((value) => check("set", value))).toEqual([0, 7, 7.3, 100]);
  });

  it("refuses everything else", () => {
    expect(check("set", -1)).toBe("belowMin 0");
    expect(check("set", 100.1)).toBe("aboveMax 100");
    for (const value of ["8", null, undefined, Number.NaN, Infinity, [5], { value: 5 }, true]) {
      expect(check("set", value)).toBe("number");
    }
  });
});

describe("checkHelperValue: text", () => {
  const check = checker("input_text", { attributes: { min: 2, max: 10, pattern: "[a-z]+" } });

  it("takes any text of the right length and leaves the pattern to the form", () => {
    expect(check("set", "ABC 1")).toBe("ABC 1");
    expect(check("set", "{{ 1+1 }}")).toBe("{{ 1+1 }}");
  });

  it("counts characters like HA, an emoji is one", () => {
    expect(check("set", "😀".repeat(10))).toBe("😀".repeat(10));
    expect(check("set", "😀".repeat(11))).toBe("tooLong 10");
    expect(check("set", "a")).toBe("tooShort 2");
  });

  it("never lets through more than a state can hold", () => {
    const wide = checker("input_text", { attributes: { min: 0, max: 9999 } });

    expect(wide("set", "")).toBe("");
    expect(wide("set", "x".repeat(256))).toBe("tooLong 255");
  });

  it("refuses what is no plain text", () => {
    const control = String.fromCharCode(0);
    for (const value of [5, null, undefined, ["abc"], `ab${control}c`]) {
      expect(check("set", value)).toBe("text");
    }
  });
});

describe("checkHelperValue: option, date and time", () => {
  it("takes only one of the options, letter by letter", () => {
    const check = checker("input_select", { attributes: { options: ["read", "cook"] } });

    expect(check("set", "cook")).toBe("cook");
    for (const value of ["Cook", "", 0, undefined, ["cook"]]) {
      expect(check("set", value)).toBe("option");
    }
  });

  it("takes one part or both and adds the seconds", () => {
    const check = checker("input_datetime", { attributes: { has_date: true, has_time: true } });

    expect(check("set", { date: "2028-02-29" })).toEqual({ date: "2028-02-29" });
    expect(check("set", { time: "07:30" })).toEqual({ time: "07:30:00" });
    expect(check("set", { date: "2026-12-29", time: "23:59:59" })).toEqual({
      date: "2026-12-29",
      time: "23:59:59",
    });
  });

  it("refuses days and times there are not", () => {
    const check = checker("input_datetime", { attributes: { has_date: true, has_time: true } });

    for (const date of [
      "2026-02-30",
      "2026-13-01",
      "29.12.2026",
      "0000-01-01",
      "0001-02-29",
      5,
      null,
    ]) {
      expect(check("set", { date })).toBe("date");
    }
    for (const time of ["25:00", "24:00:00", "7:30", "07:30:00.5", 730, null]) {
      expect(check("set", { time })).toBe("time");
    }
  });

  it("refuses parts the helper has not, and anything beside them", () => {
    const check = checker("input_datetime", { attributes: { has_date: true, has_time: false } });

    const others = [
      { time: "07:30" },
      { date: "2026-12-29", timestamp: 0 },
      {},
      "2026-12-29",
      null,
    ];
    for (const value of others) expect(check("set", value)).toBe("dateParts");
  });
});

describe("checkHelperValue: counter", () => {
  const attributes = { step: 2, minimum: 0, maximum: 4 };
  const at = (state: string) => checker("counter", { state, attributes });

  it("sets whole multiples of the step within the limits, like HA", () => {
    expect(at("1")("set", 4)).toBe(4);
    expect(at("1")("set", 3)).toBe("offStep 2");
    expect(at("1")("set", 6)).toBe("aboveMax 4");
    expect(at("1")("set", 1.5)).toBe("number");
    expect(at("1")("set", 2 ** 53)).toBe("number");
  });

  it("goes below 0 without a minimum", () => {
    const open = checker("counter", { state: "0", attributes: { step: 1 } });

    expect(open("set", -1)).toBe(-1);
    expect(open("decrement")).toBeNull();
  });

  it("counts until the limit", () => {
    expect(at("3")("increment")).toBeNull();
    expect(at("4")("increment")).toBe("atMax 4");
    expect(at("0")("decrement")).toBe("atMin 0");
    expect(at("4")("reset")).toBeNull();
    expect(at("1")("increment", 5)).toBe("unexpected");
  });
});

describe("checkHelperValue: timer", () => {
  const at = (state: string) => checker("timer", { state, attributes: { duration: "0:05:00" } });

  it("allows what the timer does in its state", () => {
    const commands = ["start", "pause", "cancel", "finish"] as const;
    const allowed = (state: string) =>
      commands.filter((command) => at(state)(command) !== "timerState");

    expect(allowed("idle")).toEqual(["start"]);
    expect(allowed("active")).toEqual(["start", "pause", "cancel", "finish"]);
    expect(allowed("paused")).toEqual(["start", "cancel", "finish"]);
    expect(allowed("unknown")).toEqual(["start"]);
  });

  it("starts with its own or another real duration", () => {
    expect(at("idle")("start")).toBeNull();
    expect(at("idle")("start", "00:10:00")).toBe("00:10:00");
    for (const value of ["00:00:00", "-00:01:00", "100:00:00", "10", "00:60:00", 60, null]) {
      expect(at("idle")("start", value)).toBe("duration");
    }
    expect(at("active")("cancel", "00:10:00")).toBe("unexpected");
  });
});

describe("isStateProblem", () => {
  it("tells what was typed from what the helper cannot do now", () => {
    expect(isStateProblem({ code: "atMax" })).toBe(true);
    expect(isStateProblem({ code: "aboveMax" })).toBe(false);
  });
});
