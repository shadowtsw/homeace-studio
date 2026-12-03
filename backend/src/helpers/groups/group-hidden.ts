/**
 * Who has hidden the members of a group, put back after HA saved or deleted it. HA sets `hidden_by` of
 * every member on each save (also an unchanged one) and on delete, also over what the user or the
 * member's own integration had hidden. HA lets nobody set "integration" again, so what must stay
 * hidden is hidden as "user".
 */

/** The registry's `hidden_by`. */
export type HiddenBy = "user" | "integration" | null;

export type HiddenRepair = { entityId: string; hiddenBy: "user" | null };

export type HiddenRepairsOptions = {
  /** `hidden_by` of every member, old and new, before the save or delete. */
  before: ReadonlyMap<string, HiddenBy>;
  /** The same after it; an entity missing here is gone. */
  after: ReadonlyMap<string, HiddenBy>;
  /** The group had "hide members" on before: then "integration" may have been the group's own. */
  hidBefore: boolean;
  /** Members another group with "hide members" on contains: they stay hidden. */
  hiddenByOthers: ReadonlySet<string>;
  /** Members taken out of the group the user wants to see again. */
  showAgain?: ReadonlySet<string>;
};

/** What to set in the registry, in the order of `before`; nothing where HA left it right. */
export function hiddenRepairs({
  before,
  after,
  hidBefore,
  hiddenByOthers,
  showAgain = new Set(),
}: HiddenRepairsOptions): HiddenRepair[] {
  const repairs: HiddenRepair[] = [];

  for (const [entityId, was] of before) {
    if (!after.has(entityId)) continue;

    const now = after.get(entityId) ?? null;
    const isHiddenElsewhere = hiddenByOthers.has(entityId);

    if (showAgain.has(entityId) && !isHiddenElsewhere) {
      if (now === "integration") repairs.push({ entityId, hiddenBy: null });
      continue;
    }
    if (was === "user" && now !== "user") {
      repairs.push({ entityId, hiddenBy: "user" });
      continue;
    }
    // Hidden by its own integration (the group hid nothing) or by another group: stays hidden
    const keepsHidden = !hidBefore || isHiddenElsewhere;
    if (was === "integration" && now === null && keepsHidden) {
      repairs.push({ entityId, hiddenBy: "user" });
    }
  }

  return repairs;
}
