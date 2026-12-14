import { BadRequestException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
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
  const problems = newDescriptionProblems({ config, before });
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
