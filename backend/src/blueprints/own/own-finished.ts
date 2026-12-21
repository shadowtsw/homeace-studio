import { UnprocessableEntityException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { catalogNeeds } from "../../core/blueprints/recipe/stepNeeds";
import { unfinishedSteps } from "../../core/blueprints/recipe/unfinished";
import type { EditorService } from "../../editor/editor.service";
import { blueprintTriggerNameUnknown } from "../blueprint-errors";
import type { FlowCheckService } from "../flow-check.service";

/** Only HA's field names and targets are read from it, not its words. */
const CATALOG_LANGUAGE = "en";

/**
 * A version with a step that is not filled in (0.17.2, Fund 73) is never saved: Home Assistant would
 * load no automation on it, and say so nowhere. The app greys "Speichern" out before; this is for
 * every other way here. Without HA's catalog only the kinds HomeAce lists itself are looked at.
 * Nor one whose trigger formula reads a name HA does not know there (0.17.3, Fund 86): the
 * automations on it would never start.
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
  checks: Pick<FlowCheckService, "unknownName">;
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
  const unknown = await checks.unknownName(recipe);
  if (unknown) throw blueprintTriggerNameUnknown(unknown);
}
