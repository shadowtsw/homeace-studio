import { UnprocessableEntityException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { GATE_PROBLEM, type BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { catalogNeeds } from "../../core/blueprints/recipe/stepNeeds";
import { withTriggerBridges } from "../../core/blueprints/recipe/triggerBridges";
import { unfinishedSteps } from "../../core/blueprints/recipe/unfinished";
import type { EditorService } from "../../editor/editor.service";
import { blueprintRefused, blueprintTriggerNameUnknown } from "../blueprint-errors";
import { requireAccepted } from "../blueprints.service";
import type { BlueprintCheck } from "../check/blueprint-check";
import type { BlueprintCheckerService } from "../check/blueprint-checker.service";
import type { FlowCheckService } from "../flow-check.service";
import { requireOwnSourceUrl } from "./own-plan";

/**
 * A recipe sent for an own blueprint as it is judged and saved: accepted by the worker, and an
 * ingredient a trigger's formula reads bridged in `trigger_variables`, where HA finds it (0.17.3,
 * Fund 92). The browser does the same in `forSaving`; a client that skips it got "gespeichert" and
 * an automation that never started. Twice changes nothing: only a recipe the bridges move goes
 * through the worker once more, for the YAML HA gets.
 *
 * @throws UnprocessableEntityException `BLUEPRINT_REFUSED` when the worker refuses it.
 */
export async function acceptedOwn(
  checker: Pick<BlueprintCheckerService, "check">,
  recipe: unknown,
): Promise<Extract<BlueprintCheck, { isOk: true }>> {
  const checked = requireAccepted(await checker.check({ recipe }));
  const bridged = withTriggerBridges(checked.recipe);
  return bridged === checked.recipe
    ? checked
    : requireAccepted(await checker.check({ recipe: bridged }));
}

/**
 * The same for the next version of an own blueprint of this domain, with the source link as sent.
 *
 * @throws UnprocessableEntityException `BLUEPRINT_REFUSED`, also for a recipe of the other domain;
 *   BadRequestException `VALIDATION_FAILED` on `recipe.sourceUrl`.
 */
export async function acceptedOwnFor(
  checker: Pick<BlueprintCheckerService, "check">,
  domain: BlueprintDomain,
  recipe: unknown,
): Promise<Extract<BlueprintCheck, { isOk: true }>> {
  const checked = await acceptedOwn(checker, recipe);
  requireOwnSourceUrl(recipe);
  if (checked.recipe.domain !== domain) {
    throw blueprintRefused([{ code: GATE_PROBLEM.unsupportedDomain, path: "blueprint.domain" }]);
  }
  return checked;
}

/** Only HA's field names and targets are read from it, not its words. */
const CATALOG_LANGUAGE = "en";

/**
 * A version with a step that is not filled in (0.17.2, Fund 73) is never saved: Home Assistant would
 * load no automation on it, and say so nowhere. The app greys "Speichern" out before; this is for
 * every other way here. Without HA's catalog only the kinds HomeAce lists itself are looked at.
 * Nor one whose trigger formula reads a name HA does not know there where it fails every time
 * (0.17.3, Fund 86 and 101): the automations on it would never start.
 *
 * @throws UnprocessableEntityException `BLUEPRINT_UNFINISHED` with the kind of the first such step,
 *   `BLUEPRINT_TRIGGER_NAME_UNKNOWN` with the name and the trigger's kind.
 */
export async function requireFinished({
  recipe,
  editor,
  checks,
}: {
  recipe: Recipe;
  editor: Pick<EditorService, "getCatalog">;
  checks: Pick<FlowCheckService, "nameCheck">;
}): Promise<void> {
  const catalog = await editor.getCatalog({ language: CATALOG_LANGUAGE }).catch(() => null);
  const [first] = unfinishedSteps(recipe, { describedNeeds: catalogNeeds(catalog) });
  if (first !== undefined) {
    throw new UnprocessableEntityException(
      apiError({
        message: MESSAGE_ID.blueprintUnfinished,
        details: { params: { step: first.kind, section: first.section } },
      }),
    );
  }
  const { unknownName } = await checks.nameCheck(recipe);
  if (unknownName) throw blueprintTriggerNameUnknown(unknownName);
}
