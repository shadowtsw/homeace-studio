import { describe, expect, it } from "vitest";

import { momentText, type MomentTexts } from "../momentText";

const texts: MomentTexts = {
  today: "Heute",
  yesterday: "Gestern",
  tomorrow: "Morgen",
  at: ({ day, time }) => `${day}, ${time}`,
};
const now = new Date(2026, 11, 1, 15, 0);

/** A moment of local time as HA writes it, in UTC. */
const iso = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).toISOString();

const text = (state: string, isDate = false, locale = "de") =>
  momentText({ state, isDate, now, locale, texts });

describe("momentText", () => {
  it("says when a moment is, near ones in words", () => {
    expect(text(iso(2026, 11, 1, 23, 28))).toBe("Heute, 23:28");
    expect(text(iso(2026, 11, 1, 0, 5))).toBe("Heute, 00:05");
    expect(text(iso(2026, 11, 2, 7, 12))).toBe("Morgen, 07:12");
    expect(text(iso(2026, 10, 30, 18, 30))).toBe("Gestern, 18:30");
    expect(text(iso(2026, 10, 19, 18, 30))).toBe("19. Nov., 18:30");
    expect(text(iso(2025, 2, 5, 8, 1))).toBe("5. März 2025, 08:01");
  });

  it("reads every form HA writes a moment in", () => {
    const utc = iso(2026, 11, 1, 23, 28);

    expect(text(utc.replace("Z", "+00:00"))).toBe("Heute, 23:28");
    expect(text(utc.replace(".000Z", ".317511+00:00"))).toBe("Heute, 23:28");
    expect(text(utc.replace(".000Z", "Z"))).toBe("Heute, 23:28");
    expect(text("2026-12-01T22:28:54+02:00")).toMatch(/, \d\d:\d\d$/);
  });

  it("follows the language", () => {
    expect(text(iso(2026, 10, 19, 18, 30), false, "en")).toBe("Nov 19, 06:30 PM");
  });

  it("reads the date and time of a helper, which have no time zone", () => {
    expect(text("2026-12-24 10:00:00", true)).toBe("24. Dez., 10:00");
    expect(text("2026-12-24", true)).toBe("24. Dez.");
    expect(text("2026-12-02", true)).toBe("Morgen");
    expect(text("2027-01-02", true)).toBe("2. Jan. 2027");
    expect(text("07:00:00", true)).toBe("07:00");
    expect(text("23:59:30", true)).toBe("23:59");
  });

  it("leaves everything else alone, also a date where none is expected", () => {
    for (const state of [
      "on",
      "21.5",
      "2026",
      "unknown",
      "",
      "2026-12-24",
      "07:00:00",
      "T10:00Z",
    ]) {
      expect(text(state)).toBeNull();
    }
    for (const state of ["2026-13-45", "25:99:00", "2026-12-01T99:99:99+00:00", "bald"]) {
      expect(text(state, true)).toBeNull();
    }
  });
});
