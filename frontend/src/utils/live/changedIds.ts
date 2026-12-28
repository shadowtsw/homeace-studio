import { isPossibleEntityId } from "@/core/entityId";

/** As many as the backend names at most (`LIVE_IDS_MAX`). */
const MAX_IDS = 50;

/**
 * The entities a live message "changed" names (0.18), a renamed one with both IDs. Null when anything
 * may have changed. A missing or broken list counts as that, whole: read wrongly, it may cost a
 * reload, but never hide a change.
 */
export function readChangedIds({ ids }: Record<string, unknown>): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS) return null;
  return ids.every(isPossibleEntityId) ? [...new Set(ids)] : null;
}

/**
 * The entities a live message "changed" says were only switched, set or ran (0.18). Null for a real
 * change, and for everything that does not say so clearly (an older HomeAce, a broken message).
 */
export function readSwitchedIds(message: Record<string, unknown>): string[] | null {
  return message.isSwitchOnly === true ? readChangedIds(message) : null;
}
