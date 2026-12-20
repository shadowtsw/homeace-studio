import { describe, expect, it } from "vitest";

import { shortName } from "../shortName";

describe("shortName", () => {
  it("leaves a name as it is, in one line", () => {
    expect(shortName("Licht Küche")).toBe("Licht Küche");
    expect(shortName("  Licht\n  Küche ")).toBe("Licht Küche");
    expect(shortName("a".repeat(60))).toBe("a".repeat(60));
  });

  it("cuts a long one to 60 letters, the dots included", () => {
    const name = shortName("Leuchte einschalten ".repeat(40));
    expect(name).toMatch(/^Leuchte einschalten Leuchte.*…$/);
    expect([...name].length).toBeLessThanOrEqual(60);
    expect(name).not.toContain(" …");
  });

  it("cuts no letter in half", () => {
    expect(shortName("💡".repeat(61))).toBe(`${"💡".repeat(59)}…`);
  });
});
