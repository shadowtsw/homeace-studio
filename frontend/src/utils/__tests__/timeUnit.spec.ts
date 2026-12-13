import { describe, expect, it } from "vitest";

import { shownUnit } from "../timeUnit";

const words = { days: "d", hours: "h", minutes: "min", seconds: "s" };
const russian = { days: "д", hours: "ч", minutes: "мин", seconds: "с" };

describe("shownUnit", () => {
  it("writes units of time in the app's words", () => {
    expect(shownUnit("seconds", words)).toBe("s");
    expect(shownUnit(" Minutes ", words)).toBe("min");
    expect(shownUnit("hour", words)).toBe("h");
    expect(shownUnit("days", words)).toBe("d");
    expect(shownUnit("sec", russian)).toBe("с");
  });

  it("leaves every other unit as it is", () => {
    expect(shownUnit("°C", words)).toBe("°C");
    expect(shownUnit("%", words)).toBe("%");
    expect(shownUnit("m", words)).toBe("m");
    expect(shownUnit("Tage", words)).toBe("Tage");
  });
});
