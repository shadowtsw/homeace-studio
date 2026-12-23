import type { HomeFacts } from "@/core/blueprints/form/formModel";
import { GROUP_FIT, groupFitOf, type GroupFit } from "@/core/blueprints/import/groupFit";
import { readThingFilter } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";

import type { FillCandidates, FillRow } from "./fillCandidates";

/** Which of the quiet sentences about groups the fill list shows. */
export type GroupNotes = {
  /** Above the list: a group is offered because all its members fit. */
  fit: boolean;
  /** Under "Passt eigentlich nicht": a group is there because not all its members fit. */
  misfit: boolean;
  /** Under "Passt eigentlich nicht": a group is there because it has no member HA runs. */
  empty: boolean;
};

export const NO_GROUP_NOTES: GroupNotes = { fit: false, misfit: false, empty: false };

/**
 * Where the fill list differs from HA's own picker because of a group's members (0.17.3): HA does
 * not offer a group without a class of its own; HomeAce does when all its members fit, and says
 * so. Only rows of entities count, never a device or an area of a target.
 */
export function groupNotesOf({
  candidates,
  ingredient,
  home,
}: {
  candidates: Pick<FillCandidates, "here" | "loose" | "others">;
  ingredient: Pick<Ingredient, "selector">;
  home: HomeFacts;
}): GroupNotes {
  const filter = readThingFilter(ingredient.selector);
  const facts = new Map(home.entities.map((entity) => [entity.entityId, entity]));
  const has = (rows: readonly FillRow[], fit: GroupFit): boolean =>
    rows.some((row) => {
      if (row.isDevice || row.isArea) return false;
      const entity = facts.get(row.id);
      return entity !== undefined && groupFitOf(entity, filter) === fit;
    });

  return {
    fit: has(candidates.here, GROUP_FIT.byMembers) || has(candidates.loose, GROUP_FIT.byMembers),
    misfit: has(candidates.others, GROUP_FIT.notAll),
    empty: has(candidates.others, GROUP_FIT.noMembers),
  };
}
