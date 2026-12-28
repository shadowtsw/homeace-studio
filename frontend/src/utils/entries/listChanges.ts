import type { EntityIdMove } from "@/utils/drafts";

/** An entry or a plain entity as a list has it. */
export type Listed = {
  entityId: string;
  name: string;
  /** HA's own ID of it, which stays whatever its entity ID is; missing for YAML without an id. */
  registryId?: string;
};

/** Which one is meant: by its entity ID and by HA's own ID of it (`services/registryIds.ts`). */
export type ThingRef = Pick<Listed, "entityId" | "registryId">;

/** Only that of an entry, to send or keep. */
export const refOf = ({ entityId, registryId }: ThingRef): ThingRef => ({ entityId, registryId });

/** An entry or a plain entity that has a new entity ID in HA. */
export type NewId = EntityIdMove & Pick<Listed, "name" | "registryId">;

/** What a fresh list says of the things the one before had. */
export type ListChanges<T extends Listed> = { renamed: NewId[]; gone: T[] };

/**
 * Whether two are the same thing in HA: by HA's own ID, whatever the entity IDs are. Where one of
 * them has none, only the entity ID can tell.
 */
export const isSameThing = (first: ThingRef, second: ThingRef): boolean =>
  first.registryId && second.registryId
    ? first.registryId === second.registryId
    : first.entityId === second.entityId;

/**
 * Who has a new entity ID and who is gone (0.18, Fund 132). An entity ID alone does not tell: it can
 * be handed on, so the list still has it, but for another entry. No entity ID leads two things to
 * one: whoever is `renamed` or still there is there alone.
 *
 * @example listChanges({ previous: [{ entityId: "light.a", registryId: "1", name: "A" }],
 *   next: [{ entityId: "light.b", registryId: "1", name: "A" }] })
 *   // { renamed: [{ from: "light.a", to: "light.b", name: "A" }], gone: [] }
 */
export function listChanges<T extends Listed>({
  previous,
  next,
}: {
  previous: readonly T[];
  next: readonly Listed[];
}): ListChanges<T> {
  const byEntityId = new Map(next.map((item) => [item.entityId, item]));
  const byRegistryId = new Map(
    next.flatMap((item) => (item.registryId ? [[item.registryId, item] as const] : [])),
  );
  const knownBefore = new Set(previous.map(({ registryId }) => registryId));

  function nowOf(item: T): Listed | null {
    const moved = item.registryId && byRegistryId.get(item.registryId);
    if (moved) return moved;

    const holder = byEntityId.get(item.entityId);
    if (!holder?.registryId) return holder ?? null;
    // Another entry has its ID now: a new one, or one that was known here under another ID
    return item.registryId || knownBefore.has(holder.registryId) ? null : holder;
  }

  const changes: ListChanges<T> = { renamed: [], gone: [] };
  for (const item of previous) {
    const now = nowOf(item);
    if (!now) changes.gone.push(item);
    else if (now.entityId !== item.entityId)
      changes.renamed.push({
        from: item.entityId,
        to: now.entityId,
        name: now.name,
        registryId: now.registryId,
      });
  }
  return changes;
}

/**
 * The list with one entry under its new entity ID. Returns the same list when the entry is not under
 * the old ID (any more), so a store that assigns it notices nothing.
 */
export function withNewId<T extends Listed>(
  list: T[],
  { from, to, registryId }: Omit<NewId, "name">,
): T[] {
  const isIt = (item: T): boolean =>
    item.entityId === from && !!registryId && item.registryId === registryId;
  return list.some(isIt)
    ? list.map((item) => (isIt(item) ? { ...item, entityId: to } : item))
    : list;
}

/**
 * The list with a fresh copy of one thing, e.g. HA's answer to a save. The list says which entity ID
 * it has: the answer may be older than a rename, and its entity ID another one's by now.
 */
export const withFresh = <T extends Listed>(list: readonly T[], fresh: T): T[] =>
  list.map((item) => (isSameThing(item, fresh) ? { ...fresh, entityId: item.entityId } : item));
