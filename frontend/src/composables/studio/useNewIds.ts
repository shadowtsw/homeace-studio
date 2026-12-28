import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityIdMove } from "@/utils/drafts";

/** An entry or a plain entity that has a new entity ID in HA. */
export type NewId = EntityIdMove & { name: string };

/**
 * What is missing in the lists because it has a new entity ID, given in HA's own UI or by another
 * window of HomeAce (0.18). The lists themselves say so, so it also holds for what was renamed while
 * this page was closed or asleep.
 */
export function useNewIds() {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const { entryOf, entityOf } = useKnownEntries();

  /** Its new ID; null for one that is gone. */
  function newIdOf(entityId: string): NewId | null {
    for (const { from, to } of [...entriesStore.renamed, ...lookups.renamed]) {
      const found = from === entityId ? (entryOf(to) ?? entityOf(to)) : undefined;
      if (found) return { from, to, name: found.name };
    }
    return null;
  }

  return { newIdOf };
}
