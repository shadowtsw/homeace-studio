import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

/**
 * The entity list with the folder an entry really has (0.17.1, Fund 54). The backend reads the
 * folders of plain entities only (their own scope); scripts, scenes, helpers and automations keep
 * theirs in the entries list, where it is also right after every move. Entities without an entry
 * keep what the backend said.
 *
 * @example withEntryFolders([script], [{ entityId: script.entityId, categoryPath: "House/Terrace" }])
 *   // → [{ ...script, categoryPath: "House/Terrace" }]
 */
export function withEntryFolders(
  entities: readonly EntityOption[],
  entries: readonly Pick<Entry, "entityId" | "categoryPath">[],
): EntityOption[] {
  const folders = new Map(entries.map((entry) => [entry.entityId, entry.categoryPath]));

  return entities.map((entity) => {
    const folder = folders.get(entity.entityId);

    return folder === undefined || folder === entity.categoryPath
      ? entity
      : { ...entity, categoryPath: folder };
  });
}
