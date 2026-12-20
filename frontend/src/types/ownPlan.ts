import type { Recipe } from "@/core/blueprints/recipe/recipe";

/** What a new version means for one automation: required values it lacks, own ones without use. */
export type UpdatePlanRow = {
  entityId: string;
  missing: string[];
  unused: string[];
  /** Asked with `checkFlows`: HA's reason it would not load it on the new version, else null. */
  refusal?: string | null;
  /** Asked with `checkFlows`: HA's reason it does not load it now, so it goes along; else null. */
  stuck?: string | null;
};

/**
 * Before saving the next version; saves nothing. `rows`: one per automation on the main file.
 * `next`: the number it gets. `outside`: the number the file state gets when it was changed outside
 * HomeAce, else null. `dropping`: versions that drop out because all would grow too large.
 */
export type UpdatePlan = {
  rows: UpdatePlanRow[];
  next: number;
  outside: number | null;
  dropping: number[];
  /** The version the main file holds now; automations that stay keep this one. */
  current: number;
  /** The recipe the main file holds now: "Was sich ändert" compares with it when it moved on. */
  currentRecipe: Recipe | null;
  /** The main file's hash now; a draft read at another one is based on an older state. */
  fileHash: string | null;
  /** Changed outside HomeAce so that it cannot be read: saving overwrites it (review 16.12., 16). */
  isUnreadable: boolean;
};
