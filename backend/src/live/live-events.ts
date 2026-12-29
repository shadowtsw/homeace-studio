import { HELPER_DOMAINS, KIND_BY_DOMAIN } from "../entries/entries.constants";
import { isRecord } from "../common/utils/record";
import type { HaEvent } from "../ha/ha.types";
import { FLOW_KIND } from "../editor/editor.model";
import { isHiddenNow, shownState } from "../hidden-texts/hidden-text";
import { EVENT_PREFIX, eventTypeIn, eventValuesOf } from "../lookups/event-values";

export const STATE_CHANGED_EVENT = "state_changed";
export const ENTITY_REGISTRY_EVENT = "entity_registry_updated";

/** Registry changes always matter: names, icons, areas, labels and categories come from there. */
export const REGISTRY_EVENTS: readonly string[] = [
  ENTITY_REGISTRY_EVENT,
  "category_registry_updated",
  "label_registry_updated",
  "area_registry_updated",
];

/**
 * HA has finished starting: what is missing now is gone. Until then the lists keep what only had no
 * state yet (`RestartProofStates`), and no other event tells that an entity did not come back.
 */
const HA_STARTED_EVENT = "homeassistant_started";

/** Every event type the live updates listen to. */
export const LIVE_EVENT_TYPES: readonly string[] = [
  STATE_CHANGED_EVENT,
  HA_STARTED_EVENT,
  ...REGISTRY_EVENTS,
];

const DOMAIN_SEPARATOR = ".";

type StateObject = { state?: unknown; attributes?: Record<string, unknown> };

/** The state object of a state change, or null when it is missing (a created or removed entity). */
export function stateObjectOf(value: unknown): StateObject | null {
  if (!isRecord(value)) return null;
  return {
    state: value.state,
    attributes: isRecord(value.attributes) ? value.attributes : undefined,
  };
}

/** Domains whose runs the "Verlauf" tab shows. */
const RUN_DOMAINS: ReadonlySet<string> = new Set([FLOW_KIND.automation, FLOW_KIND.script]);

/**
 * What changes when a run starts or ends (HA 2025.8 to 2026.12): `current` counts the running
 * runs, `last_triggered` is the start of the latest one. The state stays "on".
 */
const RUN_ATTRIBUTES = ["current", "last_triggered"] as const;

/**
 * Whether an HA event changes something the UI shows.
 *
 * State changes count only for automations, scripts, scenes and HA-managed helpers, and only when
 * the state itself changes (not just attributes like `last_triggered`) or stays hidden from now on.
 * Sensors and config-entry helpers such as template sensors change all the time and would cause
 * constant reloads.
 */
export function isRelevantChange(event: HaEvent): boolean {
  if (event.event_type !== STATE_CHANGED_EVENT) return LIVE_EVENT_TYPES.includes(event.event_type);

  const entityId = typeof event.data.entity_id === "string" ? event.data.entity_id : "";
  const domain = entityId.split(DOMAIN_SEPARATOR)[0] ?? "";
  const isShownDomain = KIND_BY_DOMAIN[domain] !== undefined || HELPER_DOMAINS.has(domain);

  if (!isShownDomain) return false;

  const oldState = stateObjectOf(event.data.old_state);
  const newState = stateObjectOf(event.data.new_state);

  // Created or removed entities (one side missing) and real state changes both count.
  if (oldState?.state !== newState?.state) return true;
  // A text helper that became a password (or none any more): the lists must hide its value at once
  return isHiddenIn(entityId, oldState) !== isHiddenIn(entityId, newState);
}

function isHiddenIn(entityId: string, now: StateObject | null): boolean {
  if (typeof now?.state !== "string") return false;
  return isHiddenNow({ entityId, now: { state: now.state, attributes: now.attributes } });
}

/**
 * The automation or script whose run started or ended, from an event that changes nothing else the
 * list shows (only the attributes `current` or `last_triggered`); null for every other event.
 * A real state change is no run signal: it already reloads everything (isRelevantChange).
 */
export function runEntityOf(event: HaEvent): string | null {
  if (event.event_type !== STATE_CHANGED_EVENT) return null;

  const entityId = typeof event.data.entity_id === "string" ? event.data.entity_id : "";
  if (!RUN_DOMAINS.has(entityId.split(DOMAIN_SEPARATOR)[0] ?? "")) return null;

  const oldState = stateObjectOf(event.data.old_state);
  const newState = stateObjectOf(event.data.new_state);
  if (!oldState || !newState || oldState.state !== newState.state) return null;

  const hasRunChanged = RUN_ATTRIBUTES.some(
    (key) => oldState.attributes?.[key] !== newState.attributes?.[key],
  );
  return hasRunChanged ? entityId : null;
}

/** What decides the classes of a group: the members HA lists at it, and the class of a member. */
const GROUP_CLASS_ATTRIBUTES = ["entity_id", "device_class"] as const;

/** The same value, or the same list in the same order (HA sends a fresh list with every event). */
export function isSameAttribute(first: unknown, second: unknown): boolean {
  if (!Array.isArray(first) || !Array.isArray(second)) return first === second;

  return first.length === second.length && first.every((item, index) => item === second[index]);
}

/**
 * Whether an HA event can change what a group counts as in a blueprint (the device classes of its
 * members, `groupClassesOf`), whatever the domain:
 *
 * - the entity registry changed (a member deleted, disabled, or shown as another class),
 * - an entity got a state or lost it (HA runs it or no longer),
 * - the members HA lists at an entity changed (other members; none while the group is unavailable
 *   or reloads after its settings were saved),
 * - the device class of an entity changed.
 *
 * A new value alone (a motion sensor or its group turning on) never counts: nobody reads every
 * state again for that.
 */
export function changesGroupClasses(event: HaEvent): boolean {
  if (event.event_type === ENTITY_REGISTRY_EVENT) return true;
  if (event.event_type !== STATE_CHANGED_EVENT) return false;

  const oldState = stateObjectOf(event.data.old_state);
  const newState = stateObjectOf(event.data.new_state);
  if (!oldState || !newState) return true;

  return GROUP_CLASS_ATTRIBUTES.some(
    (key) => !isSameAttribute(oldState.attributes?.[key], newState.attributes?.[key]),
  );
}

/** Longest state HA keeps; longer text from a broken integration is cut. */
const STATE_MAX_LENGTH = 255;
/** Longest attribute value a live state carries; the list shows only short words. */
const ATTRIBUTE_MAX_LENGTH = 100;

/**
 * The value of one entity as the entity list and the details' head show it (fields as in
 * `EntityOption`), sent with the live signal "states". Only short, fixed attributes: no lists,
 * pictures or free text without a limit.
 */
export type LiveState = {
  entityId: string;
  state: string;
  /** Set when the value of a password helper stays out of `state`; else left out. */
  isStateHidden?: true;
  unit: string | null;
  deviceClass: string | null;
  /** Event entities: what happened last ("2_short_release"); left out for others. */
  eventType?: string;
  /**
   * Event entities: what the last event brought besides its kind ({ button: "up" }; Fund 18), by
   * the rules of the entity list (`eventValuesOf`); left out when it brought nothing.
   */
  eventValues?: Record<string, string>;
  /**
   * Event entities: every event since the last batch, oldest first, at most
   * {@link LIVE_EVENTS_MAX}. A remote sends "press" and "press_release" within a moment; the
   * batch keeps one value per entity, so without this list the first would be lost.
   */
  events?: LiveEvent[];
};

/** One event of an event entity: its kind and what it brought besides. */
export type LiveEvent = { eventType: string; values: Record<string, string> };

/** At most this many events of one entity per batch: the newest. */
export const LIVE_EVENTS_MAX = 10;

/** States without an event: the entity dropped out, or nothing came yet. */
const NO_EVENT_STATES: ReadonlySet<string> = new Set(["unavailable", "unknown"]);

/** A short text attribute, cut to its limit; null for anything else. */
function shortText(value: unknown): string | null {
  return typeof value === "string" ? value.slice(0, ATTRIBUTE_MAX_LENGTH) : null;
}

/** The new value of an entity from a state change; null for anything else or a removed entity. */
export function liveStateOf(event: HaEvent): LiveState | null {
  if (event.event_type !== STATE_CHANGED_EVENT) return null;
  const entityId = typeof event.data.entity_id === "string" ? event.data.entity_id : "";
  const next = stateObjectOf(event.data.new_state);
  if (!entityId || !next || typeof next.state !== "string") return null;

  const attributes = next.attributes ?? {};
  const shown = shownState({ entityId, now: { state: next.state, attributes } });
  // Like the entity list (finding 11): only event entities name their last event, never an empty one
  const isEvent = entityId.startsWith(EVENT_PREFIX);
  const eventType = isEvent ? shortText(attributes.event_type) || null : null;
  const values = isEvent ? (eventValuesOf(attributes) ?? {}) : {};
  const hasValues = Object.keys(values).length > 0;
  // A real event (the state is its time), not the entity dropping out or coming back
  const lastEvent =
    eventType !== null && eventTypeIn(attributes) !== null && !NO_EVENT_STATES.has(next.state)
      ? { eventType, values: { ...values } }
      : null;
  return {
    entityId,
    ...shown,
    state: shown.state.slice(0, STATE_MAX_LENGTH),
    unit: shortText(attributes.unit_of_measurement),
    deviceClass: shortText(attributes.device_class),
    ...(eventType !== null ? { eventType } : {}),
    ...(hasValues ? { eventValues: values } : {}),
    ...(lastEvent ? { events: [lastEvent] } : {}),
  };
}

/**
 * The newer value of an entity in a batch, keeping the events of the older one before its own
 * (the newest {@link LIVE_EVENTS_MAX}).
 */
export function mergeLiveStates(older: LiveState | undefined, newer: LiveState): LiveState {
  if (!older?.events?.length) return newer;
  const events = [...older.events, ...(newer.events ?? [])].slice(-LIVE_EVENTS_MAX);

  return { ...newer, events };
}
