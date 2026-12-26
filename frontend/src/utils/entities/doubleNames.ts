import type { EntityOption } from "@/types/editor";

/**
 * The IDs of the entities whose full name another one has too (two "Thermostat Mitte Temperatur"
 * of one device, 0.17.3): wherever such a name stands, its entity ID stands with it, also without
 * "Technische Details". Names count as the eye reads them: trimmed, runs of blanks as one (a page
 * shows them as one), letter for letter ("Flur" is not "flur"). One pass over all entities, so a list asks the set per row and never compares names
 * itself (a home has 1,500 and more).
 *
 * @example
 * doubleNameIdsOf([
 *   { entityId: "sensor.a", name: "Temp" },
 *   { entityId: "sensor.b", name: "Temp " },
 *   { entityId: "sensor.c", name: "Humidity" },
 * ]); // Set { "sensor.a", "sensor.b" }
 */
export function doubleNameIdsOf(
  entities: readonly Pick<EntityOption, "entityId" | "name">[],
): ReadonlySet<string> {
  const idsByName = new Map<string, string[]>();
  for (const { entityId, name } of entities) {
    const key = name.trim().replace(/\s+/g, " ");
    const ids = idsByName.get(key);
    if (ids) ids.push(entityId);
    else idsByName.set(key, [entityId]);
  }

  return new Set([...idsByName.values()].filter((ids) => ids.length > 1).flat());
}
