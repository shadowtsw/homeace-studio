import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

/**
 * One source for the names of entries (finding 10): the entity list takes the name each entry has in
 * the list (automations, scripts, scenes, helpers), which follows every rename at once ("Eigenschaften",
 * the rename dialog, HA through the live updates). Without it a block dragged into a flow showed
 * the name of the moment the entity list was read ("Licht dunkel (Kopie)").
 *
 * The short name follows when it was the whole name (no device). Answers the same array when every
 * name already fits, so nothing that watches the list runs for nothing.
 */
export function withEntryNames(
  entities: EntityOption[],
  entries: readonly Pick<Entry, "entityId" | "name">[],
): EntityOption[] {
  const names = new Map(entries.map((entry) => [entry.entityId, entry.name]));
  let isChanged = false;
  const next = entities.map((entity) => {
    const name = names.get(entity.entityId);
    if (name === undefined || name === "" || name === entity.name) return entity;
    isChanged = true;
    const shortName = entity.shortName === entity.name ? name : entity.shortName;
    return { ...entity, name, shortName };
  });
  return isChanged ? next : entities;
}
