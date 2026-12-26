import { entityIdsIn } from "../common/utils/entity-ids";
import { isRecord } from "../common/utils/record";
import type { HaEntityRegistryEntry } from "../ha/ha.types";

const ENTITY_ID_KEY = "entity_id";
const ACTION_KEY = "action";
/** Script services that are not a call of one script ("script.turn_on" names it in the target). */
const SCRIPT_SERVICES = new Set(["turn_on", "turn_off", "toggle", "reload"]);

/**
 * Every entity ID a flow config names in an `entity_id` field (also in targets and lists), plus
 * scripts it calls directly (`action: script.good_night`).
 */
export function collectEntityRefs(config: unknown): Set<string> {
  const refs = new Set<string>();
  const addIds = (value: unknown): void => {
    for (const id of entityIdsIn(value)) refs.add(id);
  };
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }

    if (!isRecord(node)) return;

    for (const [key, value] of Object.entries(node)) {
      if (key === ENTITY_ID_KEY) addIds(value);

      if (key === ACTION_KEY && typeof value === "string" && value.startsWith("script.")) {
        const service = value.slice("script.".length);
        if (!SCRIPT_SERVICES.has(service)) addIds(value);
      }

      walk(value);
    }
  };

  walk(config);
  return refs;
}

/** Creation time per entity in ms, for the entries that have one (HA 2024.7 and newer). */
export function createdTimes(
  registry: readonly Pick<HaEntityRegistryEntry, "entity_id" | "created_at">[],
): Map<string, number> {
  const times = new Map<string, number>();

  for (const entry of registry) {
    if (typeof entry.created_at === "number") times.set(entry.entity_id, entry.created_at * 1000);
  }

  return times;
}
