// Copied from core/dryrun/values.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { cleanText } from "../themes/checkTheme";
import { MAX_ENTITIES, MAX_PARAM_LENGTH, type DryRunState } from "./dryrunFormat";

/** Reading values from a config, which may hold anything. */

export type Raw = Record<string, unknown>;

export function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asRecord(value: unknown): Raw {
  return isRecord(value) ? value : {};
}

/** HA allows a single item or nothing where a list is expected; this always gives a list. */
export function asList(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

export function asText(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The first of these keys the config uses; the first one when none is set. */
export function keyIn(raw: Raw, keys: readonly string[]): string {
  return keys.find((key) => key in raw) ?? keys[0] ?? "";
}

/** Appends one level to a path, as the flow view does: `join("actions", 2)` → "actions.2". */
export function join(path: string, part: string | number): string {
  return `${path}.${part}`;
}

/** A value for a reason: plain, short text without tags or invisible characters. */
export function param(value: unknown): string {
  const text = Array.isArray(value) ? value.map(plainText).join(", ") : plainText(value);
  return cleanText({ text, maxLength: MAX_PARAM_LENGTH });
}

/** A value as text: objects as JSON, nothing for undefined and null. */
function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === undefined || value === null) return "";
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

const TEMPLATE_MARK = /\{\{|\{%/;

/** A value HA would render as a template; the engine never renders them. */
export function isTemplate(value: unknown): boolean {
  return typeof value === "string" && TEMPLATE_MARK.test(value);
}

/** A number as HA's float() reads it, or null ("unavailable", "", objects, …). */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;

  const number = Number(value.trim());
  return Number.isFinite(number) ? number : null;
}

const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

export function isEntityId(value: unknown): value is string {
  return typeof value === "string" && ENTITY_ID.test(value);
}

/** Own keys only: a key from outside never reaches the prototype. */
export function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** The state of one entity, only when the home really has it (never from the prototype). */
export function stateOf(states: Record<string, DryRunState>, entityId: string): DryRunState | null {
  return hasOwn(states, entityId) ? (states[entityId] ?? null) : null;
}

/** Entity ids from a value that holds one or a list (`entity_id: light.a` or `[light.a, …]`). */
export function entityIdsIn(value: unknown): string[] {
  return asList(value).filter(isEntityId).slice(0, MAX_ENTITIES);
}

const SECONDS = { days: 86400, hours: 3600, minutes: 60, seconds: 1, milliseconds: 0.001 };
const CLOCK_TEXT = /^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/;

const notNegative = (seconds: number | null): number | null =>
  seconds !== null && seconds >= 0 ? seconds : null;

/**
 * A duration in seconds, from the ways HA writes one: a number of seconds, "HH:MM(:SS)", or
 * `{ hours, minutes, … }`. Null for templates, negative values and anything else.
 */
export function toSeconds(value: unknown): number | null {
  if (typeof value === "number") return notNegative(toNumber(value));

  if (typeof value === "string") {
    const match = CLOCK_TEXT.exec(value.trim());
    if (!match) return notNegative(toNumber(value));
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
  }

  if (!isRecord(value)) return null;

  let total = 0;
  for (const [unit, factor] of Object.entries(SECONDS)) {
    if (!(unit in value)) continue;
    const amount = toNumber(value[unit]);
    if (amount === null) return null;
    total += amount * factor;
  }
  return notNegative(total);
}

const TIME_OF_DAY = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

/** "HH:MM" or "HH:MM:SS" (also the time part of "YYYY-MM-DD HH:MM:SS") as seconds since midnight. */
export function toSecondsOfDay(value: unknown): number | null {
  if (typeof value !== "string") return null;

  const parts = value.trim().split(" ");
  const timePart = parts[parts.length - 1] ?? "";
  const match = TIME_OF_DAY.exec(timePart);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

/** "07:05:00" for the reasons. */
export function clockText(secondsOfDay: number): string {
  const whole = Math.floor(secondsOfDay);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}`;
}

/** Milliseconds since 1970 from ISO text or a number; null when it is neither. */
export function toEpochMs(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}
