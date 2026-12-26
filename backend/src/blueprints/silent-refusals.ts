import type { UnprocessableEntityException } from "@nestjs/common";

import type { Raw } from "../core/blueprints/import/tree";
import { fillRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { blueprintRunSettingInvalid, blueprintValueFixedOnly } from "./blueprint-errors";
import { runSettingIn, runSettingReason, type RunSettingProblem } from "./run-settings";
import { fixedOnlyIn, reasonOf, type FixedOnly } from "./trigger-variables";

/**
 * What HA saves without a word and then does not run, and `validate_config` does not notice either:
 * a helper where a trigger reads the value (0.17.2, Fund 77), a run setting or another key beside the
 * steps HA does not take (0.17.3, Fund 79 and 93). HomeAce finds them itself; the browser gets the
 * kind, so it can say it in its words.
 */
export const SILENT_REFUSAL = { fixedOnly: "fixedOnly", runSetting: "runSetting" } as const;

export type SilentRefusal =
  | ({ kind: typeof SILENT_REFUSAL.fixedOnly } & FixedOnly)
  | ({ kind: typeof SILENT_REFUSAL.runSetting } & RunSettingProblem);

/** The first silent refusal of a filled-in flow; `own`: its own keys beside `use_blueprint`. */
export function silentRefusalIn(recipe: Recipe, config: Raw, own: Raw = {}): SilentRefusal | null {
  const fixedOnly = fixedOnlyIn(recipe, config);
  if (fixedOnly) return { kind: SILENT_REFUSAL.fixedOnly, ...fixedOnly };
  const run = runSettingIn(recipe, config, own);
  return run && { kind: SILENT_REFUSAL.runSetting, ...run };
}

/** The same for values not filled in yet; null while a required one is missing. */
export function silentRefusalOf(recipe: Recipe, values: Raw, own: Raw = {}): SilentRefusal | null {
  const { config } = fillRecipe({ recipe, values, own });
  return config ? silentRefusalIn(recipe, config, own) : null;
}

/** As a reason in a sentence, next to those of HA (the log, `refusal` of a row). */
export function silentReason(found: SilentRefusal): string {
  return found.kind === SILENT_REFUSAL.fixedOnly
    ? (reasonOf(found) ?? "")
    : `${found.name}: ${runSettingReason(found)}`;
}

/** The answer for a write it holds back: `BLUEPRINT_VALUE_FIXED_ONLY`, `BLUEPRINT_RUN_*_INVALID`. */
export function silentRefusalError(found: SilentRefusal): UnprocessableEntityException {
  return found.kind === SILENT_REFUSAL.fixedOnly
    ? blueprintValueFixedOnly(found.name)
    : blueprintRunSettingInvalid(found);
}
