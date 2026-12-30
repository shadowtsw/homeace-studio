import { readCombo, type EventCombo } from "@/utils/flow/eventValues";

/**
 * The live signal "states" (0.17-Fund 12): values of entities changed in HA, at most every 2 s
 * (backend `live.service.ts`). Read into fresh objects with an allow-list: only short texts, at
 * most {@link MAX_STATES} entries, anything else is dropped.
 */
export type LiveState = {
  entityId: string;
  state: string;
  /** The value of a password helper stays hidden: `state` is "" then. */
  isStateHidden?: true;
  unit: string | null;
  deviceClass: string | null;
  eventType?: string;
  /** Event entities: what the last event brought besides its kind (Fund 18). */
  eventValues?: EventCombo;
  /** Event entities: every event since the last batch, oldest first (Fund 18). */
  events?: { eventType: string; values: EventCombo }[];
};

export type LiveStates = { states: LiveState[]; isTrimmed: boolean };

/** As many as the backend sends at most (`LIVE_STATES_MAX`). */
const MAX_STATES = 300;
const ID_MAX_LENGTH = 255;
const STATE_MAX_LENGTH = 255;
const ATTRIBUTE_MAX_LENGTH = 100;
/** As many events of one entity as the backend sends per batch at most (`LIVE_EVENTS_MAX`). */
const EVENTS_MAX = 10;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A short text, cut to its limit; null for anything else. */
function text(value: unknown, max: number): string | null {
  return typeof value === "string" ? value.slice(0, max) : null;
}

function stateOf(value: unknown): LiveState | null {
  if (!isRecord(value)) return null;
  const entityId = text(value.entityId, ID_MAX_LENGTH);
  const state = text(value.state, STATE_MAX_LENGTH);
  if (!entityId || state === null) return null;
  const eventType = text(value.eventType, ATTRIBUTE_MAX_LENGTH);
  const eventValues = readCombo(value.eventValues);
  const events = Array.isArray(value.events)
    ? value.events.slice(-EVENTS_MAX).flatMap(eventOf)
    : [];
  return {
    entityId,
    state,
    ...(value.isStateHidden === true ? { isStateHidden: true } : {}),
    unit: text(value.unit, ATTRIBUTE_MAX_LENGTH),
    deviceClass: text(value.deviceClass, ATTRIBUTE_MAX_LENGTH),
    ...(eventType !== null ? { eventType } : {}),
    ...(eventValues && Object.keys(eventValues).length > 0 ? { eventValues } : {}),
    ...(events.length > 0 ? { events } : {}),
  };
}

/** One event of a batch: a short kind and its values; nothing for anything else. */
function eventOf(value: unknown): { eventType: string; values: EventCombo }[] {
  if (!isRecord(value)) return [];
  const eventType = text(value.eventType, ATTRIBUTE_MAX_LENGTH);
  const values = readCombo(value.values);
  return eventType && values ? [{ eventType, values }] : [];
}

/** The values of a parsed "states" message, checked; a broken one gives none. */
export function readLiveStates(message: Record<string, unknown>): LiveStates {
  const list = Array.isArray(message.states) ? message.states.slice(0, MAX_STATES) : [];
  return {
    states: list.map(stateOf).filter((state): state is LiveState => state !== null),
    isTrimmed: message.isTrimmed === true,
  };
}
