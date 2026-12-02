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
 */
export function registryIdOf(entityId: string): string {
  return createHash("sha256").update(entityId).digest("hex").slice(0, REGISTRY_ID_LENGTH);
}
