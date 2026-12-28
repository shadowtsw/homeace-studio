import { createHash } from "node:crypto";

import { slugify } from "./fake-ha/shared";

/** HA's registry IDs are 32 hex characters. */
const REGISTRY_ID_LENGTH = 32;

/**
 * The demo's device ID for a device of this name (below this parent): fixed, so the device blocks of
 * the demo flows can name it.
 *
 * @example deviceIdOf({ name: "Floor lamp" }) // "demo_device_floor_lamp"
 */
export function deviceIdOf({ name, parent }: { name: string; parent?: string }): string {
  return `demo_device_${slugify(parent ? `${parent} ${name}` : name)}`;
}

/**
 * The demo's registry ID of an entity, like HA's 32 hex characters; fixed, so newer device blocks
 * can name their entity by it. A name for the demo, no secret: the hash only spreads the IDs.
 *
 * @param taken The entities there already: one renamed since keeps the ID of its first entity ID, so
 *   another entity with that entity ID gets a new one.
 */
export function registryIdOf(entityId: string, taken: Iterable<{ id?: string }> = []): string {
  const ids = new Set([...taken].map(({ id }) => id));
  const idFor = (text: string): string =>
    createHash("sha256").update(text).digest("hex").slice(0, REGISTRY_ID_LENGTH);

  let id = idFor(entityId);
  for (let nr = 2; ids.has(id); nr++) id = idFor(`${entityId} ${nr}`);
  return id;
}
