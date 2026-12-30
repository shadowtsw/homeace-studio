import { isRecord } from "../common/utils/record";
import { isSecretAttribute } from "../core/attributes/secretAttributes";
import { VALUE_MAX_LENGTH } from "./value-lists";

/**
 * What an event entity sends along with the kind of an event (0.17.0, Fund 18): a remote's `button`
 * ("up"), a dial's `direction` and `speed`. HA lets every integration add such values, so the rule
 * names no device: every attribute that is neither the event's kind nor one of HA's own.
 */
export const EVENT_OWN_ATTRIBUTES: ReadonlySet<string> = new Set([
  "event_type",
  "event_types",
  "friendly_name",
  "icon",
  "device_class",
  "entity_picture",
  "supported_features",
  "assumed_state",
  "attribution",
  "restored",
]);

/** At most this many values per event: Zigbee2MQTT sends one or two, the rest is broken data. */
export const EVENT_VALUE_KEYS_MAX = 10;
/** Longest name of such a value; HA's attribute names are short words. */
export const EVENT_VALUE_KEY_MAX_LENGTH = 100;

/** How far back the history of an event entity is read, and how many of its events at most. */
export const EVENT_HISTORY_DAYS = 10;

/** An event entity's ID starts with its domain. */
export const EVENT_PREFIX = "event.";
export const EVENT_HISTORY_MAX = 500;
/** At most this many kinds and different values per kind in one answer. */
export const EVENT_HISTORY_TYPES_MAX = 100;
export const EVENT_HISTORY_VALUES_MAX = 50;

/** Longest kind of event passed on, like the entity list (`eventType`). */
const EVENT_TYPE_MAX_LENGTH = 100;

/** States without an event: the device dropped out, or nothing came yet. */
const NO_EVENT_STATES: ReadonlySet<string> = new Set(["unavailable", "unknown"]);

/**
 * The values an event brought, as a fresh object: only short texts, at most
 * {@link EVENT_VALUE_KEYS_MAX} of them, never one of HA's own attributes and none that opens
 * something (`isSecretAttribute`). Null when a value is too
 * long: such an event cannot be checked, and half of it would mislead.
 */
export function eventValuesOf(attributes: unknown): Record<string, string> | null {
  if (!isRecord(attributes)) return {};

  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (EVENT_OWN_ATTRIBUTES.has(key) || typeof value !== "string") continue;
    if (key === "" || key.length > EVENT_VALUE_KEY_MAX_LENGTH) continue;
    if (value.length > VALUE_MAX_LENGTH) return null;
    if (isSecretAttribute(key, value)) continue;
    if (Object.keys(values).length >= EVENT_VALUE_KEYS_MAX) break;
    values[key] = value;
  }

  return values;
}

/** The kind of an event, cut like everywhere else; null when there is none. */
export function eventTypeIn(attributes: unknown): string | null {
  if (!isRecord(attributes)) return null;
  const type = attributes.event_type;

  return typeof type === "string" && type !== "" && type.length <= EVENT_TYPE_MAX_LENGTH
    ? type
    : null;
}

/** One kind of event and what it brought so far, the most frequent first. */
export type EventTypeValues = {
  eventType: string;
  /** The names of the values this kind brought, in the order first seen. */
  keys: string[];
  /** Each different set of values once ({ button: "up" }); empty when it brings none. */
  values: Record<string, string>[];
  /** How many events of this kind were read. */
  count: number;
};

/** What HA's history says an event entity sent (GET /api/entities/:entityId/event-values). */
export type EventValueHistory = {
  entityId: string;
  days: number;
  /** More events than read: only the newest {@link EVENT_HISTORY_MAX} count. */
  isTrimmed: boolean;
  types: EventTypeValues[];
};

/** One row of HA's `history/history_during_period` (compressed: state, attributes, time). */
type HistoryRow = { s?: unknown; a?: unknown; lu?: unknown };

type Seen = {
  keys: string[];
  combos: Map<string, { values: Record<string, string>; count: number; last: number }>;
  count: number;
};

/**
 * The events of one entity from HA's history, grouped by kind: which values each kind brought, each
 * set once, the most frequent first (then the newest). Rows without an event, without a kind or with
 * a value too long are left out; only the newest {@link EVENT_HISTORY_MAX} count.
 */
export function eventValueHistory({
  entityId,
  rows,
}: {
  entityId: string;
  rows: unknown;
}): EventValueHistory {
  const list = Array.isArray(rows) ? (rows as HistoryRow[]) : [];
  const events = list.filter(
    (row) => isRecord(row) && typeof row.s === "string" && !NO_EVENT_STATES.has(row.s),
  );
  const newest = events.slice(-EVENT_HISTORY_MAX);

  const byType = new Map<string, Seen>();
  newest.forEach((row, index) => {
    const type = eventTypeIn(row.a);
    const values = eventValuesOf(row.a);
    if (type === null || values === null) return;

    let seen = byType.get(type);
    if (!seen) {
      if (byType.size >= EVENT_HISTORY_TYPES_MAX) return;
      seen = { keys: [], combos: new Map(), count: 0 };
      byType.set(type, seen);
    }
    seen.count += 1;
    for (const key of Object.keys(values)) if (!seen.keys.includes(key)) seen.keys.push(key);

    const signature = JSON.stringify(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
    const combo = seen.combos.get(signature);
    if (combo) {
      combo.count += 1;
      combo.last = index;
    } else if (Object.keys(values).length > 0 && seen.combos.size < EVENT_HISTORY_VALUES_MAX) {
      seen.combos.set(signature, { values, count: 1, last: index });
    }
  });

  const types = [...byType.entries()].map(([eventType, seen]) => ({
    eventType,
    keys: seen.keys,
    values: [...seen.combos.values()]
      .sort((first, second) => second.count - first.count || second.last - first.last)
      .map((combo) => combo.values),
    count: seen.count,
  }));

  return {
    entityId,
    days: EVENT_HISTORY_DAYS,
    isTrimmed: events.length > EVENT_HISTORY_MAX,
    types,
  };
}
