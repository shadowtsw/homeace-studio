import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { NameCheck } from "@/types/ownPlan";

import { apiPost } from "./api";

/**
 * A new own blueprint before saving (0.17.3, Fund 86): what the names in its trigger formulas mean,
 * as `own/plan` says it for one in HA. Nothing is saved.
 */
export function checkOwnNames(recipe: Recipe): Promise<NameCheck> {
  return apiPost<NameCheck>({ path: "/blueprints/own/names", body: { recipe } });
}
