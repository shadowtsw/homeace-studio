import type { HaEntityRegistryEntry } from "../../ha/ha.types";

type RegistryFields = Pick<
  HaEntityRegistryEntry,
  "entity_id" | "platform" | "config_entry_id" | "unique_id"
>;

/**
 * The config entry of a helper made through HA's dialog (template, "Schalter als …"), when the entity
 * is that helper's own: the handler's platform, its `unique_id` is the entry ID (HA's dialog makes one
 * entity per entry), the entry is one HA lists for the handler, and its domain is one `isKind` takes.
 * Null for anything else. The list (`entry.mapper.ts`) and the services ask the same, so a row never
 * offers what the backend then refuses (review 0.17, R2-F4).
 *
 * @example ownEntryIdOf({ registryEntry, platform: "template", entryIds, isKind }) // "01JF…"
 */
export function ownEntryIdOf({
  registryEntry,
  platform,
  entryIds,
  isKind,
}: {
  registryEntry: RegistryFields;
  platform: string;
  entryIds: ReadonlySet<string>;
  isKind: (domain: string) => boolean;
}): string | null {
  const entryId = registryEntry.config_entry_id;
  const domain = registryEntry.entity_id.split(".")[0] ?? "";
  const isOwn =
    registryEntry.platform === platform &&
    entryId !== null &&
    registryEntry.unique_id === entryId &&
    entryIds.has(entryId) &&
    isKind(domain);

  return isOwn ? entryId : null;
}
