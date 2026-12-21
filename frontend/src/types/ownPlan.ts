import type { Recipe } from "@/core/blueprints/recipe/recipe";

/**
 * Why HA would not run it, found by HomeAce itself (HA saves it without a word): a helper where a
 * trigger reads the value (0.17.2, Fund 77), a run setting HA does not take (0.17.3, Fund 79).
 * `name`: the ingredient that gives it, else the blueprint's name.
 */
export type PlanWhy =
  | { kind: "fixedOnly"; name: string; reason: string }
  | { kind: "runSetting"; setting: "mode" | "max"; value: string; name: string };

/** What a new version means for one automation: required values it lacks, own ones without use. */
export type UpdatePlanRow = {
  entityId: string;
  missing: string[];
  unused: string[];
  /** Asked with `checkFlows`: HA's reason it would not load it on the new version, else null. */
  refusal?: string | null;
  /** Asked with `checkFlows`: HA's reason it does not load it now, so it goes along; else null. */
  stuck?: string | null;
  /** With `refusal` when HomeAce found it itself: the browser says it in its own words. */
  why?: PlanWhy;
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
  /**
   * A trigger's formula reads a name HA does not know when it triggers (0.17.3, Fund 86): HA's
   * strict render said so. `path`: "triggers.0", `kind`: "template". Saving is refused.
   */
  unknownName?: { name: string; path: string; kind: string } | null;
};
