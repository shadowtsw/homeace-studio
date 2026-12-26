import type { Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { unfinishedSteps } from "../core/blueprints/recipe/unfinished";
import type { FlowCheckService } from "./flow-check.service";
import { planFor } from "./own/own-plan";
import { STAND_STILL_REASON, type StandStill, type UnavailableBlueprintFlow } from "./stand-still";

/** What is known of a flow that stands still: the blueprint as a recipe, null when unreadable. */
export type StillFlow = Pick<UnavailableBlueprintFlow, "domain" | "stored"> & {
  recipe: Recipe | null;
};

/**
 * Why HA does not load a flow whose blueprint file is there and fine for HA (0.17.2, Fund 74): the
 * blueprint itself has a step that is not filled in, the flow lacks a required value, or HA refuses
 * what the blueprint makes with its values. In this order: a value alone helps nobody while the
 * blueprint is unfinished. Never throws; what cannot be found out is `unknown`.
 */
export async function whyStill(
  { domain, stored, recipe }: StillFlow,
  checks: Pick<FlowCheckService, "refusalOf">,
): Promise<Pick<StandStill, "reason" | "step" | "detail">> {
  if (!recipe) return { reason: STAND_STILL_REASON.unknown };
  const [unfinished] = unfinishedSteps(recipe);
  if (unfinished) {
    const { section, kind } = unfinished;
    return { reason: STAND_STILL_REASON.unfinished, step: { section, kind } };
  }

  const values = valuesOf(stored);
  if (planFor(recipe, values).missing.length > 0) return { reason: STAND_STILL_REASON.needsInput };
  const refusal = await checks.refusalOf({ domain, recipe, values, stored }).catch(() => null);
  return refusal === null
    ? { reason: STAND_STILL_REASON.unknown }
    : { reason: STAND_STILL_REASON.refused, detail: refusal };
}

function valuesOf(stored: Raw): Raw {
  const use = stored.use_blueprint;
  const input = typeof use === "object" && use !== null ? (use as Raw).input : undefined;
  return typeof input === "object" && input !== null ? (input as Raw) : {};
}
