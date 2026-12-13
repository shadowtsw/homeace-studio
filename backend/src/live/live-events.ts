import { HELPER_DOMAINS, KIND_BY_DOMAIN } from "../entries/entries.constants";
import type { HaEvent } from "../ha/ha.types";

export const STATE_CHANGED_EVENT = "state_changed";

/** Registry changes always matter: names, icons, areas, labels and categories come from there. */
export const REGISTRY_EVENTS: readonly string[] = [
  "entity_registry_updated",
  "category_registry_updated",
  "label_registry_updated",
  "area_registry_updated",
];

/** Every event type the live updates listen to. */
export const LIVE_EVENT_TYPES: readonly string[] = [STATE_CHANGED_EVENT, ...REGISTRY_EVENTS];

const DOMAIN_SEPARATOR = ".";

type StateObject = { state?: unknown; attributes?: Record<string, unknown> } | null | undefined;

/** Domains whose runs the "Verlauf" tab shows. */
const RUN_DOMAINS: ReadonlySet<string> = new Set(["automation", "script"]);

/**
 * What changes when a run starts or ends (HA 2025.8 to 2026.12): `current` counts the running
 * runs, `last_triggered` is the start of the latest one. The state stays "on".
 */
const RUN_ATTRIBUTES = ["current", "last_triggered"] as const;

/**
 * Whether an HA event changes something the UI shows.
 *
 * State changes count only for automations, scripts, scenes and HA-managed helpers, and only when
 * the state itself changes (not just attributes like `last_triggered`). Sensors and config-entry
 * helpers such as template sensors change all the time and would cause constant reloads.
 */
export function isRelevantChange(event: HaEvent): boolean {
  if (REGISTRY_EVENTS.includes(event.event_type)) return true;
  if (event.event_type !== STATE_CHANGED_EVENT) return false;

  const entityId = typeof event.data.entity_id === "string" ? event.data.entity_id : "";
  const domain = entityId.split(DOMAIN_SEPARATOR)[0] ?? "";
  const isShownDomain = KIND_BY_DOMAIN[domain] !== undefined || HELPER_DOMAINS.has(domain);

  if (!isShownDomain) return false;

  const oldState = (event.data.old_state as StateObject)?.state;
  const newState = (event.data.new_state as StateObject)?.state;

  // Created or removed entities (one side missing) and real state changes both count.
  return oldState !== newState;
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

  const oldState = event.data.old_state as StateObject;
  const newState = event.data.new_state as StateObject;
  if (!oldState || !newState || oldState.state !== newState.state) return null;

  const hasRunChanged = RUN_ATTRIBUTES.some(
    (key) => oldState.attributes?.[key] !== newState.attributes?.[key],
  );
  return hasRunChanged ? entityId : null;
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
  unit: string | null;
  deviceClass: string | null;
  /** Event entities: what happened last ("2_short_release"); left out for others. */
  eventType?: string;
};

const EVENT_PREFIX = "event.";

/** A short text attribute, cut to its limit; null for anything else. */
function shortText(value: unknown): string | null {
  return typeof value === "string" ? value.slice(0, ATTRIBUTE_MAX_LENGTH) : null;
}

/** The new value of an entity from a state change; null for anything else or a removed entity. */
export function liveStateOf(event: HaEvent): LiveState | null {
  if (event.event_type !== STATE_CHANGED_EVENT) return null;
  const entityId = typeof event.data.entity_id === "string" ? event.data.entity_id : "";
  const next = event.data.new_state as StateObject;
  if (!entityId || !next || typeof next.state !== "string") return null;

  const attributes = next.attributes ?? {};
  // Like the entity list (finding 11): only event entities name their last event, never an empty one
  const eventType = entityId.startsWith(EVENT_PREFIX)
    ? shortText(attributes.event_type) || null
    : null;
  return {
    entityId,
    state: next.state.slice(0, STATE_MAX_LENGTH),
    unit: shortText(attributes.unit_of_measurement),
    deviceClass: shortText(attributes.device_class),
    ...(eventType !== null ? { eventType } : {}),
  };
}
