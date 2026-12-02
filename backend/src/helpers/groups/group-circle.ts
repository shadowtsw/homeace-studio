/**
 * Whether a group would contain itself through its members, directly or over other groups. A group
 * must not; HomeAce Studio checks it before it saves a group or renames one.
 */

/** What is known about the groups of a home, to walk down from a group's members. */
export type GroupGraph = {
  /** The members of each group as stored (entity or registry IDs), by the group's entity ID. */
  members: ReadonlyMap<string, readonly string[]>;
  /** The entity ID a registry ID stands for; undefined when HA has none. */
  entityIdOf: (ref: string) => string | undefined;
  /** Groups whose members cannot be read right now (a YAML group that is not available). */
  unreadable: ReadonlySet<string>;
};

export type CircleCheck =
  | { ok: true }
  /** The way round, from the group back to itself: ["light.a", "light.b", "light.a"]. */
  | { ok: false; reason: "circle"; path: string[] }
  /** A group on the way whose members cannot be read now: there is no telling. */
  | { ok: false; reason: "unreadable"; group: string };

export type CheckCircleOptions = {
  /** The group to save, by its entity ID (for a rename: the new one). */
  group: string;
  /** Its members as they would be saved. */
  members: readonly string[];
  graph: GroupGraph;
};

const ENTITY_ID_SEPARATOR = ".";

/**
 * Walks down from the members, through every group on the way, and stops where it reaches the group
 * itself. Several ways to the same member (a diamond) are fine; each group is visited once.
 */
export function checkCircle({ group, members, graph }: CheckCircleOptions): CircleCheck {
  const visited = new Set<string>();
  const resolve = (ref: string): string | undefined =>
    ref.includes(ENTITY_ID_SEPARATOR) ? ref : graph.entityIdOf(ref);

  const walk = (refs: readonly string[], way: string[]): CircleCheck => {
    for (const ref of refs) {
      const entityId = resolve(ref);

      if (entityId === undefined) continue;
      if (entityId === group) return { ok: false, reason: "circle", path: [group, ...way, group] };
      if (visited.has(entityId)) continue;
      visited.add(entityId);
      if (graph.unreadable.has(entityId))
        return { ok: false, reason: "unreadable", group: entityId };

      const inner = graph.members.get(entityId);
      if (!inner) continue;

      const found = walk(inner, [...way, entityId]);
      if (!found.ok) return found;
    }

    return { ok: true };
  };

  return walk(members, []);
}
