import { isPossibleEntityId } from "../core/entityId";
import type { HaEvent } from "../ha/ha.types";
import { ENTITY_REGISTRY_EVENT } from "../ha/recent-renames";
import { STATE_CHANGED_EVENT } from "./live-events";

/** The entity IDs a change touched, each once; null: anything may have changed. */
export type ChangedIds = readonly string[] | null;

/** More IDs than this in one burst count as "anything": the UI reads everything again then. */
export const LIVE_IDS_MAX = 50;

/** Events about one entity; categories, labels, areas and the end of HA's start are about many. */
const ENTITY_EVENTS: readonly string[] = [STATE_CHANGED_EVENT, ENTITY_REGISTRY_EVENT];

/**
 * What an event that counts (`isRelevantChange`) touched: a renamed entity with its new ID and the
 * old one (`old_entity_id`). A missing or odd ID counts as "anything".
 */
export function changedIdsOf({ event_type, data }: HaEvent): ChangedIds {
  if (!ENTITY_EVENTS.includes(event_type)) return null;

  const { entity_id: id, old_entity_id: oldId } = data;
  const ids = oldId === undefined ? [id] : [oldId, id];
  return ids.every(isPossibleEntityId) ? ids : null;
}

export function mergeIds(first: ChangedIds, second: ChangedIds): ChangedIds {
  if (!first || !second) return null;
  const ids = [...new Set([...first, ...second])];
  return ids.length <= LIVE_IDS_MAX ? ids : null;
}
