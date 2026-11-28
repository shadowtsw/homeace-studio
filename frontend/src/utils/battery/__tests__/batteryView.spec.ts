import { describe, expect, it } from "vitest";

import type { BatteryDevice } from "@/services/batteryService";

import { groupDevices, levelOf, needsCare, silentHours, visibleDevices } from "../batteryView";

const NOW = Date.UTC(2026, 10, 28, 12, 0);
const hoursAgo = (hours: number): string => new Date(NOW - hours * 3_600_000).toISOString();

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
    lastReportedAt: hoursAgo(1),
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

const user = { entityId: "automation.a", name: "A", kind: "automation" as const };

describe("visibleDevices", () => {
  const devices = [
    device("weak", { percent: 8, isWeak: true, usedBy: [user] }),
    device("silent", { isSilent: true, isWeak: true }),
    device("fine"),
    device("trv", { kind: "actor", percent: 22, isWeak: true }),
  ];
  const names = (list: BatteryDevice[]): string[] => list.map((item) => item.name);

  it("filters by the quick filters; a silent device is not counted as weak", () => {
    expect(names(visibleDevices({ devices, quick: "all", kind: "all" }))).toHaveLength(4);
    expect(names(visibleDevices({ devices, quick: "weak", kind: "all" }))).toEqual(["weak", "trv"]);
    expect(names(visibleDevices({ devices, quick: "silent", kind: "all" }))).toEqual(["silent"]);
    expect(names(visibleDevices({ devices, quick: "inFlows", kind: "all" }))).toEqual(["weak"]);
  });

  it("filters sensors and actors", () => {
    expect(names(visibleDevices({ devices, quick: "all", kind: "actor" }))).toEqual(["trv"]);
  });
});

describe("levelOf", () => {
  it("is critical at half the threshold, low below it, else fine", () => {
    expect(levelOf({ device: device("a", { percent: 15 }), lowPercent: 30 })).toBe("crit");
    expect(levelOf({ device: device("a", { percent: 29 }), lowPercent: 30 })).toBe("low");
    expect(levelOf({ device: device("a", { percent: 30 }), lowPercent: 30 })).toBe("ok");
    expect(
      levelOf({ device: device("a", { percent: null, reportsLow: true }), lowPercent: 30 }),
    ).toBe("crit");
  });
});

describe("silentHours", () => {
  it("counts the hours since the last report", () => {
    expect(silentHours({ device: device("a", { lastReportedAt: hoursAgo(30) }), now: NOW })).toBe(
      30,
    );
    expect(silentHours({ device: device("a", { lastReportedAt: null }), now: NOW })).toBeNull();
  });
});

describe("groupDevices", () => {
  const devices = [
    device("flur-motion", { categoryPath: "Haus/Flur", percent: 8 }),
    device("flur-door", { categoryPath: "Haus/Flur", percent: 60 }),
    device("bad", { categoryPath: "Haus/Bad", percent: 20 }),
    device("loose", { percent: 5 }),
    device("old", { isSilent: true, lastReportedAt: hoursAgo(50) }),
    device("older", { isSilent: true, lastReportedAt: hoursAgo(90) }),
  ];

  it("puts silent devices on top, longest silence first", () => {
    expect(groupDevices({ devices, grouping: "folder" }).silent.map((item) => item.name)).toEqual([
      "older",
      "old",
    ]);
  });

  it("orders folders by their weakest device and the devices without one last", () => {
    const { groups } = groupDevices({ devices, grouping: "folder" });
    expect(groups.map((group) => [group.key, group.devices.map((item) => item.name)])).toEqual([
      ["Haus/Flur", ["flur-motion", "flur-door"]],
      ["Haus/Bad", ["bad"]],
      ["", ["loose"]],
    ]);
  });

  it("shows one list by level", () => {
    const { groups } = groupDevices({ devices, grouping: "level" });
    expect(groups.map((group) => group.devices.map((item) => item.name))).toEqual([
      ["loose", "flur-motion", "bad", "flur-door"],
    ]);
  });
});

describe("devices not watched", () => {
  const phone = device("phone", { isPhone: true, isWatched: false, percent: 5, isWeak: true });

  it("never ask for care and stay out of the filters", () => {
    expect(needsCare(phone)).toBe(false);
    expect(visibleDevices({ devices: [phone, device("a")], quick: "all", kind: "all" })).toEqual([
      device("a"),
    ]);
  });
});
