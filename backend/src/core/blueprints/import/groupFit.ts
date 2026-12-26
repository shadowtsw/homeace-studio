// Copied from core/blueprints/import/groupFit.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { entityFits, matchesEntityFilter, type EntityFacts, type ThingFilter } from "./selectors";

/**
 * What its members do to whether a group fits a thing input (0.17.3): the fill list says it in a
 * quiet line, and the check of a value needs to know when nobody can tell.
 */
export const GROUP_FIT = {
  /** No group without a class of its own, or its members change nothing. */
  none: "none",
  /** It fits, and only because all its members have a class that is asked for. */
  byMembers: "byMembers",
  /** Only the class is missing, and not all members have one that is asked for. */
  notAll: "notAll",
  /** Only the class is missing, and no member is left that HA runs (empty, all deleted or disabled). */
  noMembers: "noMembers",
  /** Only the class is missing, and HA shows no members right now: nobody can tell. */
  open: "open",
} as const;
export type GroupFit = (typeof GROUP_FIT)[keyof typeof GROUP_FIT];

/** Whether the entity fits a filter with classes as soon as it has one of them. */
function lacksOnlyClass(entity: EntityFacts, filter: ThingFilter): boolean {
  if (entityFits(entity, filter)) return false;

  return filter.entities.some(
    (entityFilter) =>
      entityFilter.deviceClasses[0] !== undefined &&
      matchesEntityFilter({ ...entity, deviceClass: entityFilter.deviceClasses[0] }, entityFilter),
  );
}

/**
 * How a group stands to a filter because of its members; `none` for everything else.
 *
 * @example groupFitOf({ entityId: "binary_sensor.hall_group", deviceClass: null, memberClasses: ["motion"], … }, motionFilter) // "byMembers"
 */
export function groupFitOf(entity: EntityFacts, filter: ThingFilter): GroupFit {
  const { memberClasses, ...withoutMembers } = entity;
  if (entity.deviceClass !== null || memberClasses === undefined) return GROUP_FIT.none;

  if (memberClasses === null) {
    return lacksOnlyClass(entity, filter) ? GROUP_FIT.open : GROUP_FIT.none;
  }
  if (entityFits(entity, filter)) {
    return entityFits(withoutMembers, filter) ? GROUP_FIT.none : GROUP_FIT.byMembers;
  }
  if (!lacksOnlyClass(entity, filter)) return GROUP_FIT.none;

  return memberClasses.length === 0 ? GROUP_FIT.noMembers : GROUP_FIT.notAll;
}

/**
 * For the check of a value that is already set: a group nobody can tell of right now is never
 * called wrong.
 */
export function entityPasses(entity: EntityFacts, filter: ThingFilter): boolean {
  return entityFits(entity, filter) || groupFitOf(entity, filter) === GROUP_FIT.open;
}
