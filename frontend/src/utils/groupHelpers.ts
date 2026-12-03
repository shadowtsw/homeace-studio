import {
  GROUP_KINDS,
  GROUP_KINDS_WITH_ALL,
  GROUP_MEMBER_DOMAINS,
  type GroupKind,
  type GroupSettings,
} from "@/constants/groupHelpers";
import { domainOf } from "@/utils/entities/entityId";

/** The kind of group an entity of this domain can join; null when HA has no group for it. */
export function groupKindOf(domain: string): GroupKind | null {
  return GROUP_KINDS.find((kind) => GROUP_MEMBER_DOMAINS[kind].includes(domain)) ?? null;
}

/** Why an entity cannot join (key below `group.misfit`): */
export type GroupMisfit =
  /** HA has no group of its kind (person, input_boolean …). */
  | "noGroup"
  /** The group's kind is set, and it is another one. */
  | "otherKind"
  /** It is in the group already. */
  | "already"
  /** It is the group itself. */
  | "self";

export type GroupMisfitOptions = {
  entityId: string;
  /** The group's kind; null while a new group has no member yet. */
  kind: GroupKind | null;
  members: readonly string[];
  /** The group's own entity ID; null for a group not in HA yet. */
  selfId: string | null;
};

/** Why this entity cannot go into the group, or null when it can. */
export function groupMisfit({
  entityId,
  kind,
  members,
  selfId,
}: GroupMisfitOptions): GroupMisfit | null {
  if (entityId === selfId) return "self";

  const memberKind = groupKindOf(domainOf(entityId));
  if (!memberKind) return "noGroup";
  if (kind && memberKind !== kind) return "otherKind";
  if (members.includes(entityId)) return "already";

  return null;
}

/** The settings a new group of this kind starts with; HA's own defaults, a sensor without type. */
export function defaultGroupSettings(kind: GroupKind | null): GroupSettings {
  const settings: GroupSettings = { members: [], hideMembers: false };

  return kind ? withKindFields({ settings, kind }) : settings;
}

/** Only the fields this kind has: "Alle Entitäten", or the sensor's "Typ" and "Nicht-numerisch …". */
export function withKindFields({
  settings,
  kind,
}: {
  settings: GroupSettings;
  kind: GroupKind;
}): GroupSettings {
  const { members, hideMembers } = settings;
  const result: GroupSettings = { members: [...members], hideMembers };

  if (GROUP_KINDS_WITH_ALL.includes(kind)) result.all = settings.all ?? false;
  if (kind === "sensor") {
    if (settings.type) result.type = settings.type;
    result.ignoreNonNumeric = settings.ignoreNonNumeric ?? false;
  }

  return result;
}

/** The members with one moved up (-1) or down (+1); unchanged at the ends. */
export function movedMember({
  members,
  index,
  step,
}: {
  members: readonly string[];
  index: number;
  step: -1 | 1;
}): string[] {
  const target = index + step;
  const result = [...members];
  const moved = result[index];
  const other = result[target];

  if (moved === undefined || other === undefined) return result;
  result[index] = other;
  result[target] = moved;

  return result;
}

/** What still keeps a group from being created; null when it can be. */
export type NewGroupProblem = "name" | "kind" | "type";

export function newGroupProblem({
  name,
  kind,
  settings,
}: {
  name: string;
  kind: GroupKind | null;
  settings: GroupSettings;
}): NewGroupProblem | null {
  if (!name.trim()) return "name";
  if (!kind) return "kind";
  if (kind === "sensor" && !settings.type) return "type";

  return null;
}

/** The arrow the backend joins the way of a group in itself with (`GROUP_CONTAINS_ITSELF`). */
const PATH_ARROW = " → ";

/** The way of a refused group in itself, with names instead of entity IDs where they are known. */
export function circleWayNames({
  path,
  nameOf,
}: {
  path: string;
  nameOf: (entityId: string) => string | null;
}): string[] {
  return path.split(PATH_ARROW).map((entityId) => nameOf(entityId) ?? entityId);
}

/** Two group settings are the same (members in the same order). */
export function sameGroupSettings(first: GroupSettings, second: GroupSettings): boolean {
  return JSON.stringify(sortedKeys(first)) === JSON.stringify(sortedKeys(second));
}

/** The same settings with their keys in a fixed order, so comparing ignores the order of keys. */
function sortedKeys(settings: GroupSettings): Record<string, unknown> {
  const entries = Object.entries(settings).filter(([, value]) => value !== undefined);

  return Object.fromEntries(entries.sort(([first], [second]) => first.localeCompare(second)));
}
