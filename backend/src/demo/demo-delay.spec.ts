import { DEMO_DELAY_MAX_MS, demoDelayMs } from "./demo-delay";

describe("demoDelayMs", () => {
  it("is off without demo mode, whatever the delay says", () => {
    expect(demoDelayMs({ demo: undefined, delay: "2000" })).toBe(0);
    expect(demoDelayMs({ demo: "false", delay: "2000" })).toBe(0);
  });

  it("is off in demo mode without a delay", () => {
    expect(demoDelayMs({ demo: "true", delay: undefined })).toBe(0);
    expect(demoDelayMs({ demo: "true", delay: "" })).toBe(0);
  });

  it("takes a whole number of ms in demo mode", () => {
    expect(demoDelayMs({ demo: "true", delay: "2000" })).toBe(2000);
    expect(demoDelayMs({ demo: "1", delay: " 300 " })).toBe(300);
  });

  it("ignores values that are no positive whole number", () => {
    expect(demoDelayMs({ demo: "true", delay: "-5" })).toBe(0);
    expect(demoDelayMs({ demo: "true", delay: "1.5" })).toBe(0);
    expect(demoDelayMs({ demo: "true", delay: "abc" })).toBe(0);
  });

  it("caps very long delays", () => {
    expect(demoDelayMs({ demo: "true", delay: "999999" })).toBe(DEMO_DELAY_MAX_MS);
  });
});
