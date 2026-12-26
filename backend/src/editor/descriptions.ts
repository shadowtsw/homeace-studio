import { BadRequestException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import { FIELD_KIND } from "../core/blueprints/import/blueprintFormat";
import type { Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { newDescriptionProblems, type DescriptionProblem } from "../core/flow/descriptions";

/** The validation message for each reason, as the frontend knows them. */
const MESSAGE_OF: Record<DescriptionProblem["reason"], MessageId> = {
  notText: MESSAGE_ID.isString,
  tooLong: MESSAGE_ID.maxLength,
  lineBreak: MESSAGE_ID.invalidValue,
};

/**
 * Checks the descriptions of a flow's blocks again (0.17.0, Fund 17): every one that is new or
 * changed must be one line of plain text of at most 100 characters. One that HA already had stays
 * as it is, wherever its block went.
 *
 * @param prefix - Where the flow sits in the request body ("config", "recipe.flow").
 * @throws BadRequestException `VALIDATION_FAILED` with one field per description that cannot be
 *   taken (`config.actions.0.alias`: `MAX_LENGTH`).
 */
export function requireDescriptions({
  config,
  before,
  prefix,
}: {
  config: unknown;
  before: unknown;
  prefix: string;
}): void {
  refuseProblems(newDescriptionProblems({ config, before }), prefix);
}

function refuseProblems(problems: DescriptionProblem[], prefix: string): void {
  if (problems.length === 0) return;
  throw new BadRequestException(
    apiError({
      message: MESSAGE_ID.validationFailed,
      details: {
        fields: problems.map(({ path, reason }) => ({
          field: `${prefix}.${path}.alias`,
          message: MESSAGE_OF[reason],
        })),
      },
    }),
  );
}

/**
 * Checks the descriptions of the own steps in the blueprint's places again, as in a flow (review
 * 16.12., finding 11): new or changed ones one line of at most 100 characters. One HA already had
 * (`before`: the stored values) or the blueprint gives as default stays as it is. Other values
 * are no steps; an `alias` there is none.
 *
 * @throws BadRequestException `VALIDATION_FAILED` with a field per description
 *   (`values.also_do.0.alias`: `MAX_LENGTH`).
 */
export function requirePlaceDescriptions({
  recipe,
  values,
  before = {},
}: {
  recipe: Recipe;
  values: Raw;
  before?: Raw;
}): void {
  const places = recipe.ingredients.filter((item) => item.field === FIELD_KIND.slot);
  // By position, not by key: a place named "data", "target" or "options" would be skipped as a
  // field of a step and its steps not checked at all (counter-review G12)
  const config = places.map(({ key }) => values[key]);
  const known = [Object.values(before), places.map((item) => item.default)];
  const problems = newDescriptionProblems({ config, before: known }).map((problem) => {
    const [index, ...rest] = problem.path.split(".");
    return { ...problem, path: [places[Number(index)].key, ...rest].join(".") };
  });

  refuseProblems(problems, "values");
}
