import { describe, expect, it } from "vitest";

import type { BatteryDevice } from "@/services/batteryService";

import {
  againSteps,
  fillMessage,
  isQuietValid,
  messagesPerDay,
  notifyHits,
  phoneName,
  quietMinutes,
  toBackendMessage,
} from "../batteryNotify";

function device(name: string, extra: Partial<BatteryDevice> = {}): BatteryDevice {
  return {
    deviceId: name,
    name,
    areaId: null,
    areaName: null,
    categoryPath: null,
    manufacturer: null,
    model: null,
    kind: "sensor",
    deviceType: "motion",
    labels: [],
    batteryEntityId: `sensor.${name}_battery`,
    entityIds: [`sensor.${name}_battery`],
    percent: 80,
    reportsLow: null,
    lastReportedAt: null,
    unavailableSince: null,
    silentAfterHours: 72,
    silentRule: null,
    isSilent: false,
    isWeak: false,
    batteryType: null,
    usedBy: [],
    isPhone: false,
    isWatched: true,
    ...extra,
  };
}

const WORDS = { device: "Gerät", area: "Bereich", level: "Stand", threshold: "Schwelle" };

describe("messages", () => {
  it("turns the placeholders of the user's language into the backend's", () => {
    expect(toBackendMessage("{Gerät} ({Bereich}) hat {Stand}, {Gerät}", WORDS)).toBe(
      "{device} ({area}) hat {level}, {device}",
    );
    expect(toBackendMessage("{device} unter {Schwelle} {Sonst}", WORDS)).toBe(
      "{device} unter {threshold} {Sonst}",
    );
  });

  it("fills them in for the preview", () => {
    expect(
      fillMessage({
        message: "Batterie von {Gerät} ({area}) nur noch {Stand}",
        words: WORDS,
        values: { device: "Flur", area: "EG", level: "8 %", threshold: "30 %" },
      }),
    ).toBe("Batterie von Flur (EG) nur noch 8 %");
  });

  it("leaves no empty brackets behind for a device without an area", () => {
    const values = { device: "Flur", area: "", level: "8 %", threshold: "30 %" };
    const fill = (message: string): string => fillMessage({ message, words: WORDS, values });

    expect(fill("Batterie von {Gerät} ({Bereich}) nur noch {Stand}")).toBe(
      "Batterie von Flur nur noch 8 %",
    );
    expect(fill("({area}) {Gerät}")).toBe("Flur");
    expect(fill("{Gerät} in {Bereich}: {Stand}")).toBe("Flur in : 8 %");
  });

  it("names phones the way the companion app made them a service", () => {
    expect(phoneName("pixel_8")).toBe("Pixel 8");
    expect(phoneName("Tims iPhone")).toBe("Tims iPhone");
  });
});

describe("notifyHits", () => {
  const used = { entityId: "automation.a", name: "A", kind: "automation" as const };
  const devices = [
    device("fine"),
    device("weak20", { percent: 20, usedBy: [used] }),
    device("weak8", { percent: 8 }),
    device("smoke", { percent: null, reportsLow: true }),
    device("silent", { percent: 5, isSilent: true }),
  ];
  const names = (options: Parameters<typeof notifyHits>[1]): string[] =>
    notifyHits(devices, options).map((hit) => hit.device.name);

  it("lists weak, low and (when wanted) silent devices, the lowest first", () => {
    expect(names({ percent: 30, scope: "all", silent: true })).toEqual([
      "weak8",
      "weak20",
      "smoke",
      "silent",
    ]);
    expect(names({ percent: 15, scope: "all", silent: false })).toEqual(["weak8", "smoke"]);
    expect(names({ percent: 30, scope: "used", silent: true })).toEqual(["weak20"]);
  });
});

describe("how often", () => {
  it("counts the quiet time across midnight", () => {
    expect(quietMinutes({ from: "22:00", to: "07:00" })).toBe(9 * 60);
    expect(quietMinutes(null)).toBe(0);
  });

  it("warns only for repeated messages", () => {
    const quiet = { from: "22:00", to: "07:00" };
    expect(messagesPerDay({ options: { repeat: "once", everyHours: 1, quiet }, hits: 4 })).toBe(0);
    expect(messagesPerDay({ options: { repeat: "daily", everyHours: 1, quiet }, hits: 4 })).toBe(4);
    // 15 waking hours, every 6 hours: 3 checks
    expect(messagesPerDay({ options: { repeat: "every", everyHours: 6, quiet }, hits: 4 })).toBe(
      12,
    );
  });

  it("reports again only at steps below the threshold", () => {
    expect(againSteps(30)).toEqual([10, 5]);
    expect(againSteps(8)).toEqual([5]);
  });

  it("accepts a quiet time only with two different times", () => {
    expect(isQuietValid({ from: "22:00", to: "07:00" })).toBe(true);
    expect(isQuietValid({ from: "22:00", to: "22:00" })).toBe(false);
    expect(isQuietValid({ from: "", to: "07:00" })).toBe(false);
    expect(isQuietValid(null)).toBe(true);
  });
});

describe("devices not watched", () => {
  it("get no message in the preview", () => {
    const phone = device("phone", { isWatched: false, percent: 5 });
    expect(notifyHits([phone], { percent: 30, scope: "all", silent: true })).toEqual([]);
  });
});
