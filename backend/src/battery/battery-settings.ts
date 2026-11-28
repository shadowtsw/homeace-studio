import { cleanText } from "../core/themes/checkTheme";
import { isRecord } from "../common/utils/record";
import {
  DEFAULT_BATTERY_SETTINGS,
  DEVICE_ID_PATTERN,
  MAX_BATTERY_TYPE_LENGTH,
  MAX_LOW_PERCENT,
  MAX_RULE_VALUE_LENGTH,
  MAX_RULES,
  MAX_WATCH_CHOICES,
  MIN_LOW_PERCENT,
  SILENT_HOURS,
} from "./battery.constants";
import {
  BATTERY_RULE_FIELD,
  type BatteryRule,
  type BatteryRuleField,
  type BatterySettings,
} from "./battery.model";

const isRuleField = (value: unknown): value is BatteryRuleField =>
  Object.values<unknown>(BATTERY_RULE_FIELD).includes(value);

const isSilentHours = (value: unknown): value is number =>
  typeof value === "number" && (SILENT_HOURS as readonly number[]).includes(value);

/** A battery type as plain text: no tags, no invisible characters, at most 40 characters. */
export function cleanBatteryType(text: string): string {
  return cleanText({ text, maxLength: MAX_BATTERY_TYPE_LENGTH });
}

function cleanRule(raw: unknown): BatteryRule | null {
  if (!isRecord(raw) || !isRuleField(raw.field) || !isSilentHours(raw.hours)) return null;
  if (typeof raw.value !== "string") return null;

  const value = cleanText({ text: raw.value, maxLength: MAX_RULE_VALUE_LENGTH });
  return value ? { field: raw.field, value, hours: raw.hours } : null;
}

function cleanTypes(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};

  const types: Record<string, string> = {};
  for (const [deviceId, text] of Object.entries(raw)) {
    if (!DEVICE_ID_PATTERN.test(deviceId) || typeof text !== "string") continue;
    const type = cleanBatteryType(text);
    if (type) types[deviceId] = type;
  }
  return types;
}

function cleanWatch(raw: unknown): Record<string, boolean> {
  if (!isRecord(raw)) return {};

  const watch: Record<string, boolean> = {};
  for (const [deviceId, value] of Object.entries(raw).slice(0, MAX_WATCH_CHOICES)) {
    if (DEVICE_ID_PATTERN.test(deviceId) && typeof value === "boolean") watch[deviceId] = value;
  }
  return watch;
}

/**
 * The battery settings as they may be used: anything unknown or out of range falls back to the
 * default or is dropped. Runs on every read of the overlay and on every write, so a file edited by
 * hand or an old version can never bring a wrong value in.
 */
export function normalizeBatterySettings(raw: unknown): BatterySettings {
  if (!isRecord(raw)) return structuredClone(DEFAULT_BATTERY_SETTINGS);

  const lowPercent =
    typeof raw.lowPercent === "number" &&
    Number.isInteger(raw.lowPercent) &&
    raw.lowPercent >= MIN_LOW_PERCENT &&
    raw.lowPercent <= MAX_LOW_PERCENT
      ? raw.lowPercent
      : DEFAULT_BATTERY_SETTINGS.lowPercent;
  const restHours = isSilentHours(raw.restHours)
    ? raw.restHours
    : DEFAULT_BATTERY_SETTINGS.restHours;
  const rules = Array.isArray(raw.rules)
    ? raw.rules
        .map(cleanRule)
        .filter((rule): rule is BatteryRule => rule !== null)
        .slice(0, MAX_RULES)
    : [];

  return {
    lowPercent,
    restHours,
    rules,
    types: cleanTypes(raw.types),
    watch: cleanWatch(raw.watch),
  };
}
