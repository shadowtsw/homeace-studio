import type { BatteryDevice } from "@/services/batteryService";

/** The filters with numbers (owner's choice, dummy Stand 2): Alle · unter X % · still · in Abläufen. */
export const BATTERY_QUICK = ["all", "weak", "silent", "inFlows"] as const;
export type BatteryQuick = (typeof BATTERY_QUICK)[number];

export const BATTERY_KIND_FILTER = ["all", "sensor", "actor"] as const;
export type BatteryKindFilter = (typeof BATTERY_KIND_FILTER)[number];

/** "Nach Ordner" first (owner's wish, dummy Stand 3), then area, then level only. */
export const BATTERY_GROUPING = ["folder", "area", "level"] as const;
export type BatteryGrouping = (typeof BATTERY_GROUPING)[number];

/** The durations a rule can choose, as the backend accepts them. */
export const SILENT_HOURS = [12, 24, 48, 72, 120, 192, 336] as const;
/** Choices for "schwach ab". */
export const LOW_PERCENT_CHOICES = [15, 20, 25, 30, 40, 50] as const;
/** Suggestions when typing a battery type; any other text is fine too. */
export const BATTERY_TYPE_SUGGESTIONS = [
  "CR2032",
  "CR2450",
  "CR1632",
  "CR123A",
  "AA",
  "AAA",
  "2× AA",
  "2× AAA",
  "4× AA",
] as const;

const HOUR_MS = 60 * 60 * 1000;

/** Weak or silent, and watched: a device left out never asks for care. */
export function needsCare(device: BatteryDevice): boolean {
  return device.isWatched && (device.isWeak || device.isSilent);
}

export type VisibleDevicesOptions = {
  devices: readonly BatteryDevice[];
  quick: BatteryQuick;
  kind: BatteryKindFilter;
};

/**
 * What the filters let through, watched devices only (the others have their own fold at the end);
 * a silent device counts as silent, not as weak.
 */
export function visibleDevices({ devices, quick, kind }: VisibleDevicesOptions): BatteryDevice[] {
  return devices.filter((device) => {
    if (!device.isWatched) return false;
    if (kind !== "all" && device.kind !== kind) return false;
    if (quick === "weak") return device.isWeak && !device.isSilent;
    if (quick === "silent") return device.isSilent;
    if (quick === "inFlows") return needsCare(device) && device.usedBy.length > 0;
    return true;
  });
}

export type BatteryLevel = "ok" | "low" | "crit";

/** Colour of the bar: critical at half the threshold or less, low below it. */
export function levelOf({
  device,
  lowPercent,
}: {
  device: BatteryDevice;
  lowPercent: number;
}): BatteryLevel {
  if (device.reportsLow === true) return "crit";
  if (device.percent === null) return "ok";
  if (device.percent <= lowPercent / 2) return "crit";
  return device.percent < lowPercent ? "low" : "ok";
}

/** Hours since a moment (at least 0). */
export function hoursSince({ iso, now }: { iso: string; now: number }): number {
  return Math.max(0, (now - Date.parse(iso)) / HOUR_MS);
}

/** Hours since the last report; null when none is known. */
export function silentHours({
  device,
  now,
}: {
  device: BatteryDevice;
  now: number;
}): number | null {
  if (!device.lastReportedAt) return null;
  return Math.max(0, (now - Date.parse(device.lastReportedAt)) / HOUR_MS);
}

/** Weakest first: "low" from a binary sensor counts as empty, an unknown value last. */
function sortValue(device: BatteryDevice): number {
  if (device.reportsLow === true) return 0;
  return device.percent ?? 101;
}

export type BatteryGroup = {
  /** Folder path or area name; "" for devices without one (shown last). */
  key: string;
  devices: BatteryDevice[];
};

export type GroupedDevices = {
  /** "Melden sich nicht mehr": always on top, longest silence first. */
  silent: BatteryDevice[];
  groups: BatteryGroup[];
};

/** The list as the view shows it: silent devices on top, the rest grouped and weakest first. */
export function groupDevices({
  devices,
  grouping,
}: {
  devices: readonly BatteryDevice[];
  grouping: BatteryGrouping;
}): GroupedDevices {
  const silent = devices
    .filter((device) => device.isSilent)
    .sort(
      (first, second) =>
        Date.parse(first.lastReportedAt ?? "1970-01-01") -
        Date.parse(second.lastReportedAt ?? "1970-01-01"),
    );
  const rest = devices
    .filter((device) => !device.isSilent)
    .sort((first, second) => sortValue(first) - sortValue(second));

  if (grouping === "level")
    return { silent, groups: rest.length ? [{ key: "", devices: rest }] : [] };

  const keyOf = (device: BatteryDevice): string =>
    (grouping === "folder" ? device.categoryPath : device.areaName) ?? "";
  const byKey = new Map<string, BatteryDevice[]>();
  for (const device of rest)
    byKey.set(keyOf(device), [...(byKey.get(keyOf(device)) ?? []), device]);

  // Groups ordered by their weakest device; the one without a folder or area last
  const groups = [...byKey.entries()]
    .map(([key, list]) => ({ key, devices: list }))
    .sort((first, second) => {
      if (!first.key !== !second.key) return first.key ? -1 : 1;
      const weakest = (group: BatteryGroup): number => sortValue(group.devices[0] as BatteryDevice);
      return weakest(first) - weakest(second) || first.key.localeCompare(second.key);
    });

  return { silent, groups };
}
