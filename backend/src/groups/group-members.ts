import type { HaEntityRegistryEntry, HaState } from "../ha/ha.types";

/** The integration behind group helpers and groups from YAML (`light: - platform: group`). */
const GROUP_PLATFORM = "group";

/** What HA can group this way. Such a group is named like its members, e.g. `light.living_room`. */
const GROUP_DOMAINS: ReadonlySet<string> = new Set([
  "binary_sensor",
  "button",
  "calendar",
  "cover",
  "event",
  "fan",
  "light",
  "lock",
  "media_player",
  "notify",
  "sensor",
  "switch",
  "valve",
]);

export type GroupHelper = {
  entityId: string;
  memberIds: string[];
};

export type GroupSources = {
  states: readonly HaState[];
  registry: readonly Pick<HaEntityRegistryEntry, "entity_id" | "platform">[];
};

/**
 * The groups that are not named `group.…`: helpers, and groups from YAML. HA lists the members in the
 * state, but not while the group is unavailable or disabled (see {@link groupsWithoutMembers}).
 *
 * Other entities list members too and are left out: templates may set any attribute, and an
 * integration's own groups (Hue, MQTT …) follow when a member is renamed.
 */
export function groupHelpersOf({ states, registry }: GroupSources): GroupHelper[] {
  const platforms = new Map(registry.map((entry) => [entry.entity_id, entry.platform]));
  const helpers: GroupHelper[] = [];

  for (const { entity_id: entityId, attributes } of states) {
    const members = attributes.entity_id;
    // Without a registry entry (YAML without unique_id) the members are the only sign of a group
    const platform = platforms.get(entityId) ?? GROUP_PLATFORM;
    const isGroupDomain = GROUP_DOMAINS.has(entityId.split(".")[0] ?? "");
    if (!isGroupDomain || platform !== GROUP_PLATFORM || !Array.isArray(members)) continue;

    const memberIds = members.filter(
      (member): member is string => typeof member === "string" && member !== entityId,
    );
    helpers.push({ entityId, memberIds });
  }

  return helpers;
}

/** Group helpers HA shows no members of right now: unavailable or disabled. */
export function groupsWithoutMembers(sources: GroupSources): string[] {
  const known = new Set(groupHelpersOf(sources).map((helper) => helper.entityId));

  return sources.registry
    .filter((entry) => entry.platform === GROUP_PLATFORM && !known.has(entry.entity_id))
    .map((entry) => entry.entity_id);
}
