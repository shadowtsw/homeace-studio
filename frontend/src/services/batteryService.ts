import type { EntryKind } from "@/types/entry";

import { apiFetch, apiSend } from "./api";

export type BatteryRuleField = "label" | "deviceType" | "area";
export type BatteryRule = { field: BatteryRuleField; value: string; hours: number };

export type BatterySettings = {
  lowPercent: number;
  restHours: number;
  rules: BatteryRule[];
  /** Own battery types by HA device id. */
  types: Record<string, string>;
};

export type DeviceType =
  | "motion"
  | "door"
  | "window"
  | "water"
  | "smoke"
  | "climateSensor"
  | "button"
  | "thermostat"
  | "lock"
  | "cover"
  | "valve"
  | "light"
  | "switch"
  | "other";

/** One device with a battery, as the backend sees it (docs/features/battery.md). */
export type BatteryDevice = {
  deviceId: string;
  name: string;
  areaId: string | null;
  areaName: string | null;
  categoryPath: string | null;
  manufacturer: string | null;
  model: string | null;
  kind: "sensor" | "actor";
  deviceType: DeviceType;
  labels: string[];
  batteryEntityId: string;
  entityIds: string[];
  percent: number | null;
  reportsLow: boolean | null;
  lastReportedAt: string | null;
  silentAfterHours: number;
  silentRule: BatteryRule | null;
  isSilent: boolean;
  isWeak: boolean;
  batteryType: { text: string; source: "own" | "batteryNotes" } | null;
  usedBy: { entityId: string; name: string; kind: EntryKind }[];
};

export type BatteryCounts = {
  all: number;
  weak: number;
  silent: number;
  needsCare: number;
  inFlows: number;
};

export type BatteryOverview = {
  devices: BatteryDevice[];
  counts: BatteryCounts;
  settings: BatterySettings;
  choices: {
    labels: { id: string; name: string }[];
    areas: { id: string; name: string }[];
    deviceTypes: DeviceType[];
  };
};

export type BatterySettingsInput = Omit<BatterySettings, "types">;

export function fetchBattery(): Promise<BatteryOverview> {
  return apiFetch<BatteryOverview>({ path: "/battery" });
}

export function saveBatterySettings(settings: BatterySettingsInput): Promise<BatterySettings> {
  return apiSend<BatterySettings>({ method: "PUT", path: "/battery/settings", body: settings });
}

export type SaveBatteryTypeOptions = { deviceId: string; type: string };

/** An own battery type for a device; empty removes it (Battery Notes counts again). */
export function saveBatteryType({
  deviceId,
  type,
}: SaveBatteryTypeOptions): Promise<BatterySettings> {
  return apiSend<BatterySettings>({
    method: "PUT",
    path: `/battery/devices/${encodeURIComponent(deviceId)}/type`,
    body: { type },
  });
}
