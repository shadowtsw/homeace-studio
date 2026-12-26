import { ValidateBy } from "class-validator";

import { isWellFormedText } from "../../core/blueprints/import/tree";
import { MESSAGE_ID } from "../../messages/message-ids";
import { withOwnMessage } from "./validation-errors";

/** C0 and C1 control characters and DEL: a tab, a line break, an escape. */
const CONTROL_CHARACTER = /\p{Cc}/u;

/** A name: no control character and no half of a character pair (core `isWellFormedText`). */
export function isPlainName(value: unknown): boolean {
  return typeof value === "string" && isWellFormedText(value) && !CONTROL_CHARACTER.test(value);
}

/**
 * A name that is written into a file of HA (`PATCH /api/entries/:entityId`, "Name in die Datei
 * schreiben"): no control character and no half of a character pair, refused with words of its own
 * (`400 ENTRY_NAME_CHARACTERS`). Null and missing stay allowed (`@IsOptional`).
 */
export function IsPlainName(): PropertyDecorator {
  return ValidateBy(
    {
      name: "isPlainName",
      validator: {
        validate: isPlainName,
        defaultMessage: () => "$property has a control character or half a character pair",
      },
    },
    withOwnMessage({ message: MESSAGE_ID.entryNameCharacters }),
  );
}
