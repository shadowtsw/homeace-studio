import { BadRequestException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { hasOwn, isEmptyValue, plainText } from "../../core/blueprints/import/tree";
import { isOwnSourceUrl } from "../../core/blueprints/recipe/identity";
import {
  hiddenIngredients,
  INGREDIENT_ROLE,
  type Recipe,
} from "../../core/blueprints/recipe/recipe";
import { NOTE_MAX_LENGTH } from "./own-history";

/** A version's note as kept: plain text, at most {@link NOTE_MAX_LENGTH} characters. */
export function cleanNote(note: string): string {
  return plainText({ text: note, maxLength: NOTE_MAX_LENGTH, isMultiline: true });
}

/**
 * Missing required values and values for ingredients the new recipe no longer has. A required
 * ingredient HA hides by `visible` is not missing: HA runs it with nothing.
 */
export function planFor(
  recipe: Recipe,
  values: Record<string, unknown>,
): { missing: string[]; unused: string[] } {
  const keys = new Set(recipe.ingredients.map((item) => item.key));
  const hidden = hiddenIngredients({ recipe, values });
  const missing = recipe.ingredients
    .filter(
      (item) =>
        item.role === INGREDIENT_ROLE.required &&
        !hidden.has(item.key) &&
        !hasValue(values, item.key),
    )
    .map((item) => item.key);
  const unused = Object.keys(values).filter((key) => !keys.has(key));
  return { missing, unused };
}

/** The same rule as saving (`cleanValues`): `{}` is no value either (review 0.17, R1-F4). */
function hasValue(values: Record<string, unknown>, key: string): boolean {
  return hasOwn(values, key) && !isEmptyValue(values[key]);
}

/**
 * The source link of an own blueprint as sent (card "Identität"): http(s); user, password, query and
 * fragment are cut when the recipe is read (`storedSourceUrl`), like on import.
 *
 * @throws BadRequestException `VALIDATION_FAILED` on `recipe.sourceUrl`.
 */
export function requireOwnSourceUrl(recipe: unknown): void {
  if (isOwnSourceUrl(recipe)) return;
  throw new BadRequestException(
    apiError({
      message: MESSAGE_ID.validationFailed,
      details: { fields: [{ field: "recipe.sourceUrl", message: MESSAGE_ID.invalidValue }] },
    }),
  );
}
