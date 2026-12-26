import type { EntityOption } from "@/types/editor";

/**
 * Values an event brings besides its kind (0.17.0, Fund 18): a remote's `button` ("up"), a dial's
 * `direction` and `speed`. HA lets every integration add such values, so nothing here names a
 * device; the backend reads them by one rule (`lookups/event-values.ts`).
 */
export type EventCombo = Record<string, string>;

/** One kind of event and the values it brought so far, the most frequent first. */
export type EventTypeValues = {
  eventType: string;
  keys: string[];
  values: EventCombo[];
  count: number;
};

/** What HA's history says an event entity sent (GET /api/entities/:entityId/event-values). */
export type EventValueHistory = {
  entityId: string;
  days: number;
  isTrimmed: boolean;
  types: EventTypeValues[];
};

/** The same limits as the backend: what goes beyond them is dropped, never trusted. */
export const EVENT_VALUE_KEYS_MAX = 10;
export const EVENT_VALUE_MAX_LENGTH = 255;
const KEY_MAX_LENGTH = 100;
const TYPE_MAX_LENGTH = 100;
const TYPES_MAX = 100;
const VALUES_MAX = 50;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isShortText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value !== "" && value.length <= max;

/** A set of values as a fresh object: short texts only, at most ten; null when it is none. */
export function readCombo(value: unknown): EventCombo | null {
  if (!isRecord(value)) return null;

  const combo: EventCombo = {};
  for (const [key, item] of Object.entries(value)) {
    if (Object.keys(combo).length >= EVENT_VALUE_KEYS_MAX) break;
    if (!isShortText(key, KEY_MAX_LENGTH) || typeof item !== "string") continue;
    if (item.length > EVENT_VALUE_MAX_LENGTH) return null;
    combo[key] = item;
  }

  return combo;
}

function readType(value: unknown): EventTypeValues | null {
  if (!isRecord(value) || !isShortText(value.eventType, TYPE_MAX_LENGTH)) return null;
  const keys = Array.isArray(value.keys)
    ? value.keys.filter((key): key is string => isShortText(key, KEY_MAX_LENGTH))
    : [];
  const values = Array.isArray(value.values)
    ? value.values
        .slice(0, VALUES_MAX)
        .map(readCombo)
        .filter((combo): combo is EventCombo => combo !== null && Object.keys(combo).length > 0)
    : [];

  return {
    eventType: value.eventType,
    keys: keys.slice(0, EVENT_VALUE_KEYS_MAX),
    values,
    count: typeof value.count === "number" ? value.count : values.length,
  };
}

/** The backend's answer, read into fresh objects with the same limits; null when it is none. */
export function readEventValueHistory(value: unknown): EventValueHistory | null {
  if (!isRecord(value) || typeof value.entityId !== "string") return null;
  const types = Array.isArray(value.types)
    ? value.types
        .slice(0, TYPES_MAX)
        .map(readType)
        .filter((type): type is EventTypeValues => type !== null)
    : [];

  return {
    entityId: value.entityId,
    days: typeof value.days === "number" ? value.days : 0,
    isTrimmed: value.isTrimmed === true,
    types,
  };
}

/**
 * The rule of Fund 18: an event entity sends values when its last event brought more than its
 * kind. A switch that only names its buttons ("1_short_release") sends none.
 */
export function sendsEventValues(entity: EntityOption): boolean {
  return entity.domain === "event" && Object.keys(entity.eventValues ?? {}).length > 0;
}

/** Same values, whatever the order of their keys. */
export function sameCombo(first: EventCombo, second: EventCombo): boolean {
  const keys = Object.keys(first);

  return (
    keys.length === Object.keys(second).length && keys.every((key) => second[key] === first[key])
  );
}

/** The names of the values one kind brings: from what came, else what the entity sends at all. */
export function keysOfType({
  entity,
  history,
  eventType,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
  eventType: string;
}): string[] {
  const seen = history?.types.find((type) => type.eventType === eventType);
  if (seen && seen.keys.length > 0) return seen.keys;
  if (entity.eventType === eventType) return Object.keys(entity.eventValues ?? {});

  return [];
}

/** What is known of one kind: seen in the history (with or without values) or never. */
export type TypeKnowledge = "values" | "plain" | "never";

export function knowledgeOf({
  entity,
  history,
  eventType,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
  eventType: string;
}): TypeKnowledge {
  if (keysOfType({ entity, history, eventType }).length > 0) return "values";
  const isSeen =
    entity.eventType === eventType ||
    (history?.types.some((type) => type.eventType === eventType) ?? false);

  return isSeen ? "plain" : "never";
}

/** Every value name the entity is known to send, for "Wert selbst eintragen" on an unseen kind. */
export function keysOfEntity({
  entity,
  history,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
}): string[] {
  const keys = [
    ...Object.keys(entity.eventValues ?? {}),
    ...(history?.types.flatMap((type) => type.keys) ?? []),
  ];

  return [...new Set(keys)];
}

/**
 * The value names an entity is known to send, or null before its first event, when nothing is
 * known (0.17.0, Fund 33, review N2). An entity that had events without values sends none, by the
 * rule of Fund 18 (`sendsEventValues`): a wall switch that only names its buttons gives an empty
 * list.
 */
export function knownKeysOf({
  entity,
  history,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
}): string[] | null {
  const keys = keysOfEntity({ entity, history });
  const hasSent =
    keys.length > 0 || entity.eventType !== undefined || (history?.types.length ?? 0) > 0;

  return hasSent ? keys : null;
}

/**
 * The sets of values one kind brought: the history's, then what came live while the menu was
 * open (newest last), each once.
 */
export function combosOfType({
  history,
  learned,
  eventType,
}: {
  history: EventValueHistory | null;
  learned: readonly { eventType: string; values: EventCombo }[];
  eventType: string;
}): { combo: EventCombo; isLearned: boolean }[] {
  const seen = (history?.types.find((type) => type.eventType === eventType)?.values ?? []).map(
    (combo) => ({ combo, isLearned: false }),
  );
  const result = [...seen];
  for (const event of learned) {
    if (event.eventType !== eventType || Object.keys(event.values).length === 0) continue;
    if (result.some((item) => sameCombo(item.combo, event.values))) continue;
    result.push({ combo: event.values, isLearned: true });
  }

  return result;
}

/** One value of one value name, and whether only the live updates brought it. */
export type KeyValue = { value: string; isLearned: boolean };

/**
 * The values one value name ("button") had (0.17.0, Fund 29): the history's of the given kinds
 * (all kinds when null), the last event's, then what came live meanwhile (newest last), each once.
 * For the value window of a condition on that attribute.
 */
export function valuesOfKey({
  entity,
  history,
  learned,
  key,
  eventTypes,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
  learned: readonly { eventType: string; values: EventCombo }[];
  key: string;
  eventTypes: readonly string[] | null;
}): KeyValue[] {
  const fits = (eventType: string | undefined): boolean =>
    eventType !== undefined && (eventTypes === null || eventTypes.includes(eventType));
  const result: KeyValue[] = [];
  const add = (value: string | undefined, isLearned: boolean): void => {
    if (value && !result.some((item) => item.value === value)) result.push({ value, isLearned });
  };

  for (const type of history?.types ?? []) {
    if (fits(type.eventType)) for (const combo of type.values) add(combo[key], false);
  }
  if (fits(entity.eventType)) add(entity.eventValues?.[key], false);
  for (const event of learned) if (fits(event.eventType)) add(event.values[key], true);

  return result;
}
