import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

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

  return { entryOf, entityOf, knownOf };
}
