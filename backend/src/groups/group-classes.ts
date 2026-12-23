import { allGroupsOf, groupsWithoutMembers, type GroupSources } from "./group-members";

/**
 * Per group the device classes of its members, for blueprint filters (0.17.3): a group without a
 * class of its own counts as what all its members are (core `classFits`). The members are the list
 * HA shows at the group, its stored setting, whatever the members report right now.
 *
 * - A member HA does not run (deleted or disabled: no state) is left out; it can trigger nothing.
 * - A member with a class of its own counts with it, a group too.
 * - A group inside without a class of its own counts with its members, each group once, so a
 *   circle ends by itself. A disabled group inside has no state and is left out like any member.
 * - A member without a class is `null` in the list.
 *
 * A group is known by the members HA lists at it, or by its registry entry (`platform: group`). One
 * from YAML without a registry entry (no `unique_id`) has neither while it is unavailable: it is
 * not in the answer then, and counts as a plain entity without a class until it is back.
 *
 * @returns By entity ID, groups only: the classes without doubles, `[]` when no member is left,
 *   and `null` when HA shows no members right now (the group is unavailable or disabled, or a
 *   group inside it is unavailable): then nobody can tell.
 */
export function groupClassesOf(sources: GroupSources): Map<string, (string | null)[] | null> {
  const groups = allGroupsOf(sources);
  const silent = new Set(groupsWithoutMembers(sources).filter((id) => !groups.has(id)));
  // Only what has a state: HA runs it
  const classOf = new Map(
    sources.states.map(({ entity_id: entityId, attributes }) => [
      entityId,
      typeof attributes.device_class === "string" ? attributes.device_class : null,
    ]),
  );

  const classes = new Map<string, (string | null)[] | null>();
  for (const groupId of silent) classes.set(groupId, null);
  for (const [groupId, memberIds] of groups) {
    classes.set(groupId, memberClassesOf({ groupId, memberIds, groups, silent, classOf }));
  }

  return classes;
}

function memberClassesOf({
  groupId,
  memberIds,
  groups,
  silent,
  classOf,
}: {
  groupId: string;
  memberIds: readonly string[];
  groups: ReadonlyMap<string, readonly string[]>;
  silent: ReadonlySet<string>;
  classOf: ReadonlyMap<string, string | null>;
}): (string | null)[] | null {
  const found = new Set<string | null>();
  // A stack and what was seen, never a recursion: a circle of groups must not hang
  const seen = new Set([groupId]);
  const waiting = [...memberIds];

  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);

    const ownClass = classOf.get(id);
    if (ownClass === undefined) continue;
    if (ownClass !== null) {
      found.add(ownClass);
      continue;
    }

    const inside = groups.get(id);
    if (inside) waiting.push(...inside);
    else if (silent.has(id)) return null;
    else found.add(null);
  }

  return [...found];
}
