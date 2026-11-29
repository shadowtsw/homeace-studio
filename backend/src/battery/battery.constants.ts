import type { BatterySettings } from "./battery.model";

/** "schwach ab" 30 % unless the user set another threshold. */
export const DEFAULT_LOW_PERCENT = 30;
export const MIN_LOW_PERCENT = 5;
export const MAX_LOW_PERCENT = 80;

/** Silent after 3 days unless a rule says otherwise ("Alle anderen"). */
export const DEFAULT_REST_HOURS = 72;

/** The durations a rule can choose: 12 h … 14 days. Nothing else is stored. */
export const SILENT_HOURS = [12, 24, 48, 72, 120, 192, 336] as const;

export const MAX_RULES = 20;
export const MAX_RULE_VALUE_LENGTH = 64;
export const MAX_BATTERY_TYPE_LENGTH = 40;
export const MAX_DEVICE_ID_LENGTH = 64;
/** HA device ids are hex strings; anything else is not kept as a key. */
export const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const DEFAULT_BATTERY_SETTINGS: BatterySettings = {
  lowPercent: DEFAULT_LOW_PERCENT,
  restHours: DEFAULT_REST_HOURS,
  rules: [],
  types: {},
  watch: {},
};

/** At most this many devices with an own "überwachen" choice (more is no real home). */
export const MAX_WATCH_CHOICES = 1000;

/** Phones and tablets of the companion app: charged every day, not watched unless chosen. */
export const MOBILE_APP_PLATFORM = "mobile_app";

export const HOUR_MS = 60 * 60 * 1000;

/**
 * The battery notification follows live changes at most this often. Each look reads the whole home,
 * and a helper or a script run changes many times a day, while new battery devices are rare.
 */
export const NOTIFY_REFRESH_GAP_MS = 60_000;

/** States that are no report of the device itself. */
export const NOT_REPORTED_STATES = new Set(["unavailable", "unknown"]);

/** Domains of entities that switch or set something: a device with one of them is an actor. */
export const ACTOR_DOMAINS = new Set([
  "climate",
  "cover",
  "fan",
  "humidifier",
  "lawn_mower",
  "light",
  "lock",
  "media_player",
  "siren",
  "switch",
  "vacuum",
  "valve",
  "water_heater",
]);

/** Battery Notes (HACS) adds a "battery type" sensor to each device it knows. */
export const BATTERY_NOTES_PLATFORM = "battery_notes";
export const BATTERY_NOTES_TYPE_SUFFIX = "_battery_type";
