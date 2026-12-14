/**
 * The live signal "states" (0.17-Fund 12): values of entities changed in HA, at most every 2 s
 * (backend `live.service.ts`). Read into fresh objects with an allow-list: only short texts, at
 * most {@link MAX_STATES} entries, anything else is dropped.
 */
export type LiveState = {
  entityId: string;
  state: string;
  unit: string | null;
  deviceClass: string | null;
  eventType?: string;
};

export type LiveStates = { states: LiveState[]; isTrimmed: boolean };

/** As many as the backend sends at most (`LIVE_STATES_MAX`). */
const MAX_STATES = 300;
const ID_MAX_LENGTH = 255;
const STATE_MAX_LENGTH = 255;
const ATTRIBUTE_MAX_LENGTH = 100;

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
  return {
    entityId,
    state,
    unit: text(value.unit, ATTRIBUTE_MAX_LENGTH),
    deviceClass: text(value.deviceClass, ATTRIBUTE_MAX_LENGTH),
    ...(eventType !== null ? { eventType } : {}),
  };
}

/** The values of a parsed "states" message, checked; a broken one gives none. */
export function readLiveStates(message: Record<string, unknown>): LiveStates {
  const list = Array.isArray(message.states) ? message.states.slice(0, MAX_STATES) : [];
  return {
    states: list.map(stateOf).filter((state): state is LiveState => state !== null),
    isTrimmed: message.isTrimmed === true,
  };
}
