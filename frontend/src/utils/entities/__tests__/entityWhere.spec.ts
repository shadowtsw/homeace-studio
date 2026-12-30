import { describe, expect, it } from "vitest";

import { deviceToName } from "../entityWhere";

describe("deviceToName", () => {
  const device = "Küchen Thermometer";

  it("names the device a name does not say", () => {
    expect(deviceToName({ label: "Temperatur", deviceName: device })).toBe(device);
  });

  it("stays quiet where the name says it, whatever the case and umlauts", () => {
    expect(deviceToName({ label: "kuechen thermometer: Batterie", deviceName: device })).toBeNull();
  });

  it("takes only whole words as said", () => {
    expect(deviceToName({ label: "Badezimmer Licht", deviceName: "Bad" })).toBe("Bad");
    expect(deviceToName({ label: "Licht (Bad)", deviceName: "Bad" })).toBeNull();
  });

  it("reads signs of a device name as text", () => {
    expect(deviceToName({ label: "Shelly (1+) Relais", deviceName: "Shelly (1+)" })).toBeNull();
  });

  it("has nothing to name without a device", () => {
    expect(deviceToName({ label: "Temperatur", deviceName: null })).toBeNull();
  });
});
