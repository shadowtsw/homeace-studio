import { BadRequestException, ConflictException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { BlueprintUse } from "../../editor/editor.model";
import type { JudgedUser } from "./own-users";

export type StayOnCheck = {
  /** The next version. */
  recipe: Recipe;
  /** The automations on the main file now, with HA's word on each. */
  users: readonly JudgedUser[];
  /** Those the browser keeps on the version so far. */
  stayOn: readonly string[];
  /** The frozen copies of this blueprint on record. */
  copyPaths: readonly string[];
  /** Which file an automation runs on, with its values. */
  useOf: (entityId: string) => Promise<BlueprintUse>;
};

/**
 * Before the next version is saved, against who runs on the main file now (review 16.12., finding
 * 5): each automation in `stayOn` must run on it, and each one that runs today must run with the new
 * version too: a value for every required ingredient, and nothing Home Assistant refuses (0.17.2,
 * Fund 74). The browser sends `stayOn` from the rows its dialog showed; one moved onto the main file
 * after that (in a second tab) is not among them and would go along unasked. Nothing is saved then.
 *
 * One that stands still already never holds the save up: it goes along, whatever the new version
 * makes of it. It cannot stay, since HA refuses it on a copy of the version so far as well.
 *
 * One in `stayOn` that runs on a copy now was moved by another save meanwhile (finding 19).
 *
 * @throws BadRequestException `BLUEPRINT_NOT_USED`; ConflictException `BLUEPRINT_ON_OTHER_VERSION`,
 *   `BLUEPRINT_CANNOT_STAY` with HA's reason, `BLUEPRINT_GOES_ALONG_MISSING` with the automation and
 *   the names of the missing ingredients, `BLUEPRINT_GOES_ALONG_REFUSED` with HA's reason.
 */
export async function requireStayOn({
  recipe,
  users,
  stayOn,
  copyPaths,
  useOf,
}: StayOnCheck): Promise<void> {
  const onMain = new Set(users.map((user) => user.entityId));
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
  for (const { entityId, missing, refusal, stuck } of users) {
    if (staying.has(entityId)) {
      if (stuck !== null) {
        throw changed(MESSAGE_ID.blueprintCannotStay, { entityId, reason: stuck });
      }
      continue;
    }
    if (stuck !== null) continue;
    if (missing.length > 0) {
      const names = missing.map(
        (key) => recipe.ingredients.find((item) => item.key === key)?.name ?? key,
      );
      throw changed(MESSAGE_ID.blueprintGoesAlongMissing, { entityId, names: names.join(", ") });
    }
    if (refusal !== null) {
      throw changed(MESSAGE_ID.blueprintGoesAlongRefused, { entityId, reason: refusal });
    }
  }
}

/** A 409: something differs from what the dialog showed, so it is read again. */
function changed(message: MessageIdOfStay, params: Record<string, string>): ConflictException {
  return new ConflictException(apiError({ message, details: { params } }));
}

type MessageIdOfStay =
  | typeof MESSAGE_ID.blueprintCannotStay
  | typeof MESSAGE_ID.blueprintGoesAlongMissing
  | typeof MESSAGE_ID.blueprintGoesAlongRefused;
