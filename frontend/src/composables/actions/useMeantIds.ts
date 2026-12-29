import { ref } from "vue";

import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import type { Listed } from "@/utils/entries/listChanges";

/**
 * The rows a dialog was opened for. While it is open HA may hand one of their entity IDs on to
 * another entry; so HA's own ID of each is kept as the lists had it when the dialog opened, and the
 * backend refuses the one that is another by now (0.18, `services/registryIds.ts`).
 *
 * @param listedAt Where the rows come from, when only one list can mean them: the lists are read one
 * after the other, so the other one may already have somebody else under the same entity ID.
 */
export function useMeantIds(
  listedAt: (id: string) => Listed | undefined = useKnownEntries().listedAt,
) {
  const ids = ref<string[] | null>(null);
  let ownIds: ReadonlyMap<string, string | undefined> = new Map();

  function open(entityIds: string[]): void {
    ownIds = new Map(entityIds.map((entityId) => [entityId, listedAt(entityId)?.registryId]));
    ids.value = entityIds;
  }

  function close(): void {
    ids.value = null;
    ownIds = new Map();
  }

  /** HA's own ID of the one meant; without an open dialog the one the lists have now. */
  const ownIdOf = (entityId: string): string | undefined =>
    ownIds.get(entityId) ?? listedAt(entityId)?.registryId;

  /** With HA's own ID each, to go on with after the dialog is closed. */
  const refsOf = (entityIds: readonly string[]) =>
    entityIds.map((entityId) => ({ entityId, registryId: ownIdOf(entityId) }));

  return { ids, open, close, refsOf };
}
