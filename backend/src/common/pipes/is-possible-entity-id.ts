import { ValidateBy, type ValidationOptions } from "class-validator";

import { isPossibleEntityId } from "../../core/entityId";

/**
 * An entity ID in a request body, by the rule of `EntityIdPipe` for the path (core
 * `isPossibleEntityId`): lowercase letters, digits and `_` on both sides of one dot, at most 255
 * characters. Never stricter than HA, so a real ID is never refused; anything else (a line break,
 * `../`, a space) never reaches HA or a log line. Refused as `400 VALIDATION_FAILED` with the field.
 *
 * @example `@IsPossibleEntityId() entityId!: string`
 * @example `@IsPossibleEntityId({ each: true }) entityIds!: string[]`
 */
export function IsPossibleEntityId(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: "isPossibleEntityId",
      validator: {
        validate: (value: unknown) => isPossibleEntityId(value),
        defaultMessage: () => "$property is no entity ID HA can have",
      },
    },
    options,
  );
}
