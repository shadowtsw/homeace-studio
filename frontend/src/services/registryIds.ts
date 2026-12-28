/** Header of HA's own ID of the entry a save is for (backend `same-entry.interceptor.ts`). */
const REGISTRY_ID_HEADER = "x-homeace-registry-id";

type Known = { entityId: string; registryId?: string };

let entriesNow: () => readonly Known[] = () => [];

/** The entry list this page works with (`entriesStore`); services know no stores. */
export function provideEntries(entries: () => readonly Known[]): void {
  entriesNow = entries;
}

/** The header for HA's own ID of an entry; none when it has no such ID (YAML without `id`). */
export const registryIdHeader = (registryId: string | undefined): Record<string, string> =>
  registryId ? { [REGISTRY_ID_HEADER]: registryId } : {};

/**
 * Says with a save which entry this page means by the entity ID. Handed on to another one in HA
 * while the page heard nothing, the backend refuses it with 409 `FLOW_CHANGED_IN_HA`, instead of
 * writing the edits of one entry into the other (0.18, Fund 132).
 */
export const sameEntryHeader = (entityId: string): Record<string, string> =>
  registryIdHeader(entriesNow().find((entry) => entry.entityId === entityId)?.registryId);
