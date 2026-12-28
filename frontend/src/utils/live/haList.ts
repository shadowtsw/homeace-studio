import type { HaList } from "@/services/api";

/** How much a list read from HA tells. */
export const LIST_STATE = {
  /** No answer yet. */
  unread: "unread",
  /** HA is still starting: something may be missing without being deleted. */
  starting: "starting",
  /** What is not in it does not exist. */
  whole: "whole",
  /** It was whole, but reading it again failed: HA may have something else by now. */
  outdated: "outdated",
} as const;
export type ListState = (typeof LIST_STATE)[keyof typeof LIST_STATE];

export function listStateOf(list: HaList<unknown>): ListState {
  return list.isHaStarting ? LIST_STATE.starting : LIST_STATE.whole;
}

export type ListItem = { entityId: string; state: string | null; isInRegistry: boolean };

/** What HA itself says of an entity whose integration is not loaded yet. */
const STATE_UNAVAILABLE = "unavailable";

/**
 * The list to show. While HA starts, those that are only a state in HA (YAML without `id` or
 * `unique_id`) are missing until their integration has loaded: the ones known here stay, as
 * "unavailable". The backend does the same (`RestartProofStates`), but one that started together with
 * HA never saw them. One with a registry entry is never missing for that reason: the backend lists it
 * from the registry, so not in the list means gone.
 */
export function withKept<T extends ListItem>({
  list,
  known,
}: {
  list: HaList<T>;
  known: readonly T[];
}): T[] {
  if (!list.isHaStarting) return list;

  const listed = new Set(list.map(({ entityId }) => entityId));
  const kept = known
    .filter(({ entityId, isInRegistry }) => !isInRegistry && !listed.has(entityId))
    .map((item) => ({ ...item, state: STATE_UNAVAILABLE }));
  return [...list, ...kept];
}
