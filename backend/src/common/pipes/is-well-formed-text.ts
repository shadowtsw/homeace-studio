import { ValidateBy } from "class-validator";

import { isWellFormedText } from "../../core/blueprints/import/tree";

/** A text without half a character pair (core `isWellFormedText`): HA could not write it. */
export function IsWellFormedText(): PropertyDecorator {
  return ValidateBy({
    name: "isWellFormedText",
    validator: {
      validate: (value: unknown) => typeof value === "string" && isWellFormedText(value),
      defaultMessage: () => "$property has half a character pair",
    },
  });
}
