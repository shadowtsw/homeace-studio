import type { EntryKind } from "../entries/entry.model";

/** What a rule for "kein Lebenszeichen" looks at; nothing else is accepted (allow-list). */
export const BATTERY_RULE_FIELD = {
  label: "label",
  deviceType: "deviceType",
  area: "area",
  /** "Name enthält …" (owner 28.11.: devices can have no label yet, a name pattern always works). */
  name: "name",
} as const;

export type BatteryRuleField = (typeof BATTERY_RULE_FIELD)[keyof typeof BATTERY_RULE_FIELD];

/**
 * "Wenn Label / Gerätetyp / Bereich = X → still ab N Stunden". `value` is a label id, a device
 * type key or an area id, so renaming a label or area in HA keeps the rule; for "name" a piece of
 * text the device name contains (any case).
 */
export type BatteryRule = { field: BatteryRuleField; value: string; hours: number };

/** Kept once for the whole home (owner 28.11.), in the overlay, checked again on every read. */
export type BatterySettings = {
  /** Below this a battery counts as weak ("schwach ab"). */
  lowPercent: number;
  /** Silent after this many hours when no rule matches ("Alle anderen"). */
  restHours: number;
  /** The first matching rule wins. */
  rules: BatteryRule[];
  /** Battery types the user entered, by HA device id; they win over Battery Notes. */
  types: Record<string, string>;
  /**
   * "Nicht überwachen" by HA device id: false leaves a device out, true watches it although it is
   * a phone (owner 28.11.: phones of the HA app are left out by default, to avoid noise).
   */
  watch: Record<string, boolean>;
};

/** What HA tells about a device, as the battery view groups and filters it. */
export const DEVICE_TYPE = {
  motion: "motion",
  door: "door",
  window: "window",
  water: "water",
  smoke: "smoke",
  climateSensor: "climateSensor",
  button: "button",
  thermostat: "thermostat",
  lock: "lock",
  cover: "cover",
  valve: "valve",
  light: "light",
  switch: "switch",
  other: "other",
} as const;

export type DeviceType = (typeof DEVICE_TYPE)[keyof typeof DEVICE_TYPE];

/** "actor": the device has something to switch; "sensor": it only reports. */
export type BatteryKind = "sensor" | "actor";

export type BatteryTypeSource = "own" | "batteryNotes";

export type BatteryUser = { entityId: string; name: string; kind: EntryKind };

export type BatteryDevice = {
  deviceId: string;
  name: string;
  areaId: string | null;
  areaName: string | null;
  /** The folder of its entities ("Haus/Flur"); null when none is sorted in. */
  categoryPath: string | null;
  manufacturer: string | null;
  model: string | null;
  kind: BatteryKind;
  deviceType: DeviceType;
  /** Label names of the device and its entities. */
  labels: string[];
  batteryEntityId: string;
  /** Every enabled entity of the device; the notification checks them for a sign of life. */
  entityIds: string[];
  /** 0–100; null for devices that only report "low" or whose value is unknown. */
  percent: number | null;
  /** Devices with only a "battery low" sensor: true when low; null when it has a percentage. */
  reportsLow: boolean | null;
  /** The newest report of any of its entities (ISO time); null when none is known. */
  lastReportedAt: string | null;
  /**
   * Every entity "unavailable" or "unknown" in HA: since when (ISO time, the newest change to that
   * state). Such a device is silent: "nicht erreichbar seit …". Null while any entity has a value.
   */
  unavailableSince: string | null;
  /** From the first matching rule, else the setting for all others. */
  silentAfterHours: number;
  /** The rule that set `silentAfterHours`; null for "Alle anderen". */
  silentRule: BatteryRule | null;
  isSilent: boolean;
  /** Below the threshold, or reports "low". */
  isWeak: boolean;
  batteryType: { text: string; source: BatteryTypeSource } | null;
  /**
   * Automations, scripts and scenes that name one of its entities; never HomeAce's own battery
   * notification (it names every device, which says nothing).
   */
  usedBy: BatteryUser[];
  /** Its battery sensor comes from the companion app (a phone or tablet). */
  isPhone: boolean;
  /**
   * Counted, notified and hinted at. False when the user chose "Nicht überwachen", or for phones
   * unless the user chose to watch them.
   */
  isWatched: boolean;
};

/** Every number counts watched devices only. */
export type BatteryCounts = {
  all: number;
  /** Left out by "Nicht überwachen" (phones included). */
  unwatched: number;
  /** Weak and not silent (a silent value is probably old). */
  weak: number;
  silent: number;
  /** Weak or silent: what the check-up counts. */
  needsCare: number;
  /** Needs care and is used by an automation, script or scene. */
  inFlows: number;
};

export type BatteryOverview = {
  devices: BatteryDevice[];
  counts: BatteryCounts;
  settings: BatterySettings;
  /** For the rule editor: labels and areas as HA names them, and the device types present. */
  choices: {
    labels: { id: string; name: string }[];
    areas: { id: string; name: string }[];
    deviceTypes: DeviceType[];
  };
};
