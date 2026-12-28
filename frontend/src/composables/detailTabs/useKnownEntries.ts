import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { isSameThing, type Listed } from "@/utils/entries/listChanges";

/** What the lists have of everything a tab can show: entries and plain entities, disabled ones too. */
export function useKnownEntries() {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();

  const entryOf = (entityId: string): Entry | undefined =>
    entriesStore.entries.find((item) => item.entityId === entityId);

  const entityOf = (entityId: string): EntityOption | undefined =>
    lookups.entities.find((item) => item.entityId === entityId) ??
    lookups.disabledEntities.find((item) => item.entityId === entityId);

  /** Without the ones that are gone meanwhile, e.g. deleted in HA while they were dragged. */
  const knownOf = (entityIds: readonly string[]): string[] =>
    entityIds.filter((entityId) => entryOf(entityId) ?? entityOf(entityId));

  /** What the lists have under this entity ID; an entry before the plain entity it is, too. */
  const listedAt = (entityId: string): Listed | undefined =>
    entryOf(entityId) ?? entityOf(entityId);

  /** Whether the lists show another thing under this entity ID by now: it was handed on in HA. */
  function isHandedOn({ entityId, registryId }: Pick<Listed, "entityId" | "registryId">): boolean {
    const holders = [entryOf(entityId), entityOf(entityId)];
    return holders.some((now) => now && !isSameThing(now, { entityId, registryId }));
  }

  return { entryOf, entityOf, knownOf, listedAt, isHandedOn };
}
