import type { EntryKind } from "@/types/entry";

import { apiFetch, apiSend } from "./api";

export type BatteryRuleField = "label" | "deviceType" | "area" | "name";
export type BatteryRule = { field: BatteryRuleField; value: string; hours: number };

export type BatterySettings = {
  lowPercent: number;
  restHours: number;
  rules: BatteryRule[];
  /** Own battery types by HA device id. */
  types: Record<string, string>;
  /** "Nicht überwachen" by HA device id (false), or a phone watched after all (true). */
  watch: Record<string, boolean>;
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
  /** All entities unavailable in HA since then ("nicht erreichbar seit …"). */
  unavailableSince: string | null;
  silentAfterHours: number;
  silentRule: BatteryRule | null;
  isSilent: boolean;
  isWeak: boolean;
  batteryType: { text: string; source: "own" | "batteryNotes" } | null;
  /** Never HomeAce's own battery notification. */
  usedBy: { entityId: string; name: string; kind: EntryKind }[];
  /** A phone or tablet of the HA app: not watched unless chosen. */
  isPhone: boolean;
  /** Counted, notified and hinted at. */
  isWatched: boolean;
};

/** Watched devices only; `unwatched` counts the others. */
export type BatteryCounts = {
  all: number;
  unwatched: number;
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

export type BatterySettingsInput = Omit<BatterySettings, "types" | "watch">;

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

export type SaveBatteryWatchOptions = { deviceId: string; watch: boolean };

/** "Nicht überwachen" (false) or "Wieder überwachen" (true). */
export function saveBatteryWatch({
  deviceId,
  watch,
}: SaveBatteryWatchOptions): Promise<BatterySettings> {
  return apiSend<BatterySettings>({
    method: "PUT",
    path: `/battery/devices/${encodeURIComponent(deviceId)}/watch`,
    body: { watch },
  });
}

/** Where the battery messages go; the backend only accepts what HA offers right now. */
export type NotifyTarget =
  { kind: "service"; service: string } | { kind: "allPhones" } | { kind: "persistent" };

export type NotifyRepeat = "once" | "daily" | "every";

/** The settings of "Bei schwacher Batterie benachrichtigen" (docs/features/battery.md). */
export type NotifyOptions = {
  percent: number;
  scope: "all" | "used";
  /** One or more; "Alle Handys" covers the single phones. */
  targets: NotifyTarget[];
  /** With the placeholders {device} {area} {level} {threshold}. */
  message: string;
  silent: boolean;
  repeat: NotifyRepeat;
  everyHours: number;
  again: boolean;
  quiet: { from: string; to: string } | null;
  language: string;
};

export type NotifyChoice = { target: NotifyTarget; label: string };

export type NotifyStatus = {
  automation: {
    entityId: string;
    name: string;
    isOn: boolean;
    /** What it was made with; "Ausführen" counts the devices it would report. */
    options: NotifyOptions;
  } | null;
  /** It was deleted in HA since the last look: said once. */
  wasDeleted: boolean;
  choices: NotifyChoice[];
};

export type CreateNotifyInput = {
  name: string;
  categoryPath: string | null;
  options: NotifyOptions;
};

export function fetchNotifyStatus(): Promise<NotifyStatus> {
  return apiFetch<NotifyStatus>({ path: "/battery/notify" });
}

/** "Ziele ändern": only the target list in the automation changes. */
export function saveNotifyTargets(targets: NotifyTarget[]): Promise<NotifyStatus> {
  return apiSend<NotifyStatus>({
    method: "PUT",
    path: "/battery/notify/targets",
    body: { targets },
  });
}

/** Makes the HA automation once; later HomeAce only brings new devices into it. */
export function createNotify(input: CreateNotifyInput): Promise<{ entityId: string }> {
  return apiSend<{ entityId: string }>({ method: "POST", path: "/battery/notify", body: input });
}
