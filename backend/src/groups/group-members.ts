import type { HaEntityRegistryEntry, HaState } from "../ha/ha.types";

/** The integration behind group helpers and groups from YAML (`light: - platform: group`). */
const GROUP_PLATFORM = "group";
const OLD_GROUP_PREFIX = "group.";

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

/** Every group with its members: helpers, groups from YAML and old ones (`group.…`). */
export function allGroupsOf(sources: GroupSources): Map<string, string[]> {
  const groups = new Map(
    groupHelpersOf(sources).map(({ entityId, memberIds }) => [entityId, memberIds]),
  );

  for (const { entity_id: entityId, attributes } of sources.states) {
    const ids = attributes.entity_id;
    if (!entityId.startsWith(OLD_GROUP_PREFIX) || !Array.isArray(ids)) continue;

    groups.set(
      entityId,
      ids.filter((id): id is string => typeof id === "string"),
    );
  }

  return groups;
}

export type CircleOptions = {
  entityId: string;
  newEntityId: string;
  groups: ReadonlyMap<string, readonly string[]>;
  /** Groups that show no members right now: what is in them is not known. */
  silentGroups: ReadonlySet<string>;
  /** Groups that name the new ID, as HA says (the silent ones). */
  alsoNaming: readonly string[];
};

/**
 * Whether a group would contain itself after the rename: a group gets an ID that it, or a group in
 * it, already names as a (missing) member. HA does not refuse that, and such a group does not work.
 *
 * @returns The group that names the new ID, or null when the rename is harmless.
 */
export function circleThroughRename({
  entityId,
  newEntityId,
  groups,
  silentGroups,
  alsoNaming,
}: CircleOptions): string | null {
  const naming = new Set(alsoNaming);
  for (const [groupId, memberIds] of groups) {
    if (memberIds.includes(newEntityId)) naming.add(groupId);
  }
  const [anyNaming] = naming;
  if (anyNaming === undefined) return null;

  const seen = new Set<string>();
  const waiting = [entityId];
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (naming.has(id)) return id;
    // It may hold the group that names the new ID
    if (silentGroups.has(id)) return anyNaming;
    if (seen.has(id)) continue;

    seen.add(id);
    waiting.push(...(groups.get(id) ?? []));
  }

  return null;
}
