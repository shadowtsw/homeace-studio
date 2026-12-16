import { BadRequestException, ConflictException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { BlueprintUse } from "../../editor/editor.service";
import { planFor } from "./own-plan";

export type StayOnCheck = {
  /** The next version. */
  recipe: Recipe;
  /** The automations on the main file now. */
  users: readonly string[];
  /** Those the browser keeps on the version so far. */
  stayOn: readonly string[];
  /** The frozen copies of this blueprint on record. */
  copyPaths: readonly string[];
  /** Which file an automation runs on, with its values. */
  useOf: (entityId: string) => Promise<BlueprintUse>;
};

/**
 * Before the next version is saved, against who runs on the main file now (review 16.12., finding
 * 5): each automation in `stayOn` must run on it, and each one that goes along must have a value for
 * every required ingredient of the new version. The browser sends `stayOn` from the rows its dialog
 * showed; one moved onto the main file after that (in a second tab) is not among them and would go
 * along unasked, and without a required value it would stand still. Nothing is saved then.
 *
 * One in `stayOn` that runs on a copy now was moved by another save meanwhile (finding 19).
 *
 * @throws BadRequestException `BLUEPRINT_NOT_USED`; ConflictException `BLUEPRINT_ON_OTHER_VERSION`,
 *   `BLUEPRINT_GOES_ALONG_MISSING` with the automation and the names of the missing ingredients.
 */
export async function requireStayOn({
  recipe,
  users,
  stayOn,
  copyPaths,
  useOf,
}: StayOnCheck): Promise<void> {
  const onMain = new Set(users);
  const stray = stayOn.find((entityId) => !onMain.has(entityId));
  if (stray !== undefined) {
    const details = { params: { entityId: stray } };
    if (copyPaths.includes((await useOf(stray)).path)) {
      throw new ConflictException(
        apiError({ message: MESSAGE_ID.blueprintOnOtherVersion, details }),
      );
    }
    throw new BadRequestException(apiError({ message: MESSAGE_ID.blueprintNotUsed, details }));
  }

  const staying = new Set(stayOn);
  for (const entityId of users) {
    if (staying.has(entityId)) continue;
    const { missing } = planFor(recipe, (await useOf(entityId)).input);
    if (missing.length === 0) continue;
    const names = missing.map(
      (key) => recipe.ingredients.find((item) => item.key === key)?.name ?? key,
    );
    throw new ConflictException(
      apiError({
        message: MESSAGE_ID.blueprintGoesAlongMissing,
        details: { params: { entityId, names: names.join(", ") } },
      }),
    );
  }
}
