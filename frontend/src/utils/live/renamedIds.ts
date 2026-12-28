import { isPossibleEntityId } from "@/core/entityId";
import type { EntityIdMove } from "@/utils/drafts";

/** As many as the backend sends at most (`RENAMES_MAX`). */
const MAX_RENAMES = 200;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function renameOf(value: unknown): EntityIdMove[] {
  if (!isRecord(value)) return [];
  const { from, to } = value;
  return isPossibleEntityId(from) && isPossibleEntityId(to) && from !== to ? [{ from, to }] : [];
}

/**
 * The new entity IDs a list of HA carries (docs/api.md, "New entity IDs"), checked into fresh
 * objects. A broken one is left out: the entry then counts as gone.
 */
export function readRenames(value: unknown): EntityIdMove[] {
  return Array.isArray(value) ? value.slice(0, MAX_RENAMES).flatMap(renameOf) : [];
}
