import type { ThingRef } from "@/utils/entries/listChanges";

/** Header of HA's own ID of the entry a request is about (backend `same-entry.interceptor.ts`). */
const REGISTRY_ID_HEADER = "x-homeace-registry-id";

let entriesNow: () => readonly ThingRef[] = () => [];

/** The entry list this page works with (`entriesStore`); services know no stores. */
export function provideEntries(entries: () => readonly ThingRef[]): void {
  entriesNow = entries;
}

/** The header for HA's own ID of an entry; none when it has no such ID (YAML without `id`). */
export const registryIdHeader = (registryId: string | undefined): Record<string, string> =>
  registryId ? { [REGISTRY_ID_HEADER]: registryId } : {};

/**
 * Says with a save, a deletion and every other action which entry this page means by the entity ID.
 * Handed on to another one in HA while the page heard nothing, the backend refuses it with 409
 * `ENTRY_HANDED_ON…` (`isOtherEntry`), instead of writing the edits of one entry into the other, or
 * deleting the other one (0.18, Fund 132).
 *
 * `registryId`: of the entry a dialog was opened for. Without it the list's: what the page shows
 * right now under the entity ID. A dialog must not leave it out, the list may have caught up since.
 */
export const sameEntryHeader = ({ entityId, registryId }: ThingRef): Record<string, string> =>
  registryIdHeader(
    registryId ?? entriesNow().find((entry) => entry.entityId === entityId)?.registryId,
  );

/** The same for a request about several plain entities, in its body: "" for one without. */
export const idsOfMany = (
  things: readonly ThingRef[],
): { entityIds: string[]; registryIds: string[] } => ({
  entityIds: things.map(({ entityId }) => entityId),
  registryIds: things.map(({ registryId }) => registryId ?? ""),
});
