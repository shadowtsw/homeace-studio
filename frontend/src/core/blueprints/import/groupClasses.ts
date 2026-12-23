// Copied from core/blueprints/import/groupClasses.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * The device class a filter asks for, for a group too (0.17.3): a group without a class of its own
 * counts as what all its members are. HA's own picker does not offer such a group; HomeAce does,
 * and says so in the fill list. Kind and integration are still checked on the group itself
 * (`matchesEntityFilter`).
 *
 * No import from `selectors.ts`, which imports this file.
 */

/** What the class check needs of an entity (see `EntityFacts`). */
export type Classed = {
  deviceClass: string | null;
  /** A group only; null: HA shows no members right now. */
  memberClasses?: readonly (string | null)[] | null;
};

/**
 * Whether an entity has one of the classes a filter asks for; an empty list allows any. A class of
 * its own decides alone (the user said what it is). Without one, a group fits when it has members
 * and every one of them has one of the classes.
 *
 * @example classFits({ deviceClass: null, memberClasses: ["motion"] }, ["motion"]) // true
 * @example classFits({ deviceClass: "door", memberClasses: ["motion"] }, ["motion"]) // false
 */
export function classFits(entity: Classed, classes: readonly string[]): boolean {
  if (classes.length === 0) return true;
  if (entity.deviceClass !== null) return classes.includes(entity.deviceClass);

  const members = entity.memberClasses;
  if (!members || members.length === 0) return false;
  return members.every((member) => member !== null && classes.includes(member));
}
