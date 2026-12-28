import type { HaEntityRegistryEntry } from "./ha.types";

/**
 * The name for an entity without state (disabled, or HA is still starting): user name, else device
 * name + own name, like most integrations name them today. HA 2026.11 leaves `has_entity_name` out
 * of the list, so it is only used when present (tested on a throwaway HA).
 */
export function registryName({
  entry,
  deviceName,
}: {
  entry: HaEntityRegistryEntry;
  deviceName: string | null;
}): string {
  if (entry.name) return entry.name;

  const usesDeviceName = entry.has_entity_name ?? deviceName !== null;
  if (usesDeviceName && deviceName)
    return entry.original_name ? `${deviceName} ${entry.original_name}` : deviceName;

  return entry.original_name ?? entry.entity_id;
}
