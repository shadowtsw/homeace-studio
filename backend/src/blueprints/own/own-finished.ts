import { UnprocessableEntityException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { catalogNeeds } from "../../core/blueprints/recipe/stepNeeds";
import { unfinishedSteps } from "../../core/blueprints/recipe/unfinished";
import type { EditorService } from "../../editor/editor.service";

/** Only HA's field names and targets are read from it, not its words. */
const CATALOG_LANGUAGE = "en";

/**
 * A version with a step that is not filled in (0.17.2, Fund 73) is never saved: Home Assistant would
 * load no automation on it, and say so nowhere. The app greys "Speichern" out before; this is for
 * every other way here. Without HA's catalog only the kinds HomeAce lists itself are looked at.
 *
 * @throws UnprocessableEntityException `BLUEPRINT_UNFINISHED` with the kind of the first such step.
 */
export async function requireFinished({
  recipe,
  editor,
}: {
  recipe: Recipe;
  editor: Pick<EditorService, "getCatalog">;
}): Promise<void> {
  const catalog = await editor.getCatalog({ language: CATALOG_LANGUAGE }).catch(() => null);
  const [first] = unfinishedSteps(recipe, { describedNeeds: catalogNeeds(catalog) });
  if (first === undefined) return;

  throw new UnprocessableEntityException(
    apiError({
      message: MESSAGE_ID.blueprintUnfinished,
      details: { params: { step: first.kind } },
    }),
  );
}
