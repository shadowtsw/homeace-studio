import { isEnvFlagOn } from "./env-flag";

describe("isEnvFlagOn", () => {
  it.each(["1", "true", "yes", "on", " TRUE ", "On"])("is on for %p", (value) => {
    expect(isEnvFlagOn(value)).toBe(true);
  });

  it.each([undefined, "", "0", "false", "no", "off", "ja"])("is off for %p", (value) => {
    expect(isEnvFlagOn(value)).toBe(false);
  });
});
