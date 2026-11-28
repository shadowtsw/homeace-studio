import { DEFAULT_BATTERY_SETTINGS } from "./battery.constants";
import { cleanBatteryType, normalizeBatterySettings } from "./battery-settings";

describe("normalizeBatterySettings", () => {
  it("gives the defaults for nothing or garbage", () => {
    expect(normalizeBatterySettings(undefined)).toEqual(DEFAULT_BATTERY_SETTINGS);
    expect(normalizeBatterySettings("x")).toEqual(DEFAULT_BATTERY_SETTINGS);
  });

  it("keeps valid values and drops what is out of range or unknown", () => {
    const settings = normalizeBatterySettings({
      lowPercent: 25,
      restHours: 192,
      rules: [
        { field: "label", value: "sicherheit", hours: 24 },
        { field: "script", value: "x", hours: 24 },
        { field: "area", value: "flur", hours: 13 },
        { field: "deviceType", value: "  ", hours: 12 },
        { field: "deviceType", value: "thermostat", hours: 12, extra: "dropped" },
      ],
      types: { abc123: "CR2032", "../evil": "x", def: 42, ghi: "<b>AA</b>‮" },
      watch: { abc123: false, phone1: true, "../x": false, def: "no" },
      unknown: true,
    });

    expect(settings).toEqual({
      lowPercent: 25,
      restHours: 192,
      rules: [
        { field: "label", value: "sicherheit", hours: 24 },
        { field: "deviceType", value: "thermostat", hours: 12 },
      ],
      types: { abc123: "CR2032", ghi: "AA" },
      watch: { abc123: false, phone1: true },
    });
  });

  it("falls back for a threshold outside 5–80 % and for a fraction", () => {
    expect(normalizeBatterySettings({ lowPercent: 95 }).lowPercent).toBe(30);
    expect(normalizeBatterySettings({ lowPercent: 2 }).lowPercent).toBe(30);
    expect(normalizeBatterySettings({ lowPercent: 22.5 }).lowPercent).toBe(30);
  });

  it("keeps at most 20 rules", () => {
    const rules = Array.from({ length: 30 }, (_, index) => ({
      field: "label",
      value: `l${index}`,
      hours: 24,
    }));
    expect(normalizeBatterySettings({ rules }).rules).toHaveLength(20);
  });
});

describe("cleanBatteryType", () => {
  it("keeps plain text of at most 40 characters", () => {
    expect(cleanBatteryType("  2× AAA ")).toBe("2× AAA");
    expect(cleanBatteryType("x".repeat(60))).toHaveLength(40);
  });
});
