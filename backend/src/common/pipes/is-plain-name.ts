import { ValidateBy } from "class-validator";

import { isPlainName } from "../../core/entries/plainName";
import { MESSAGE_ID } from "../../messages/message-ids";
import { withOwnMessage } from "./validation-errors";

/**
 * A name that is written into a file or the registry of HA (an entry's name, a new automation,
 * scene or helper, an area, a label, a folder path): no control character and no half of a
 * character pair (core `isPlainName`), refused with words of its own (`400 ENTRY_NAME_CHARACTERS`).
 * Null and missing stay allowed (`@IsOptional`, `@ValidateIf`).
 *
 * @param each - Every name of a list (`aliases`).
 */
export function IsPlainName({ each = false }: { each?: boolean } = {}): PropertyDecorator {
  return ValidateBy(
    {
      name: "isPlainName",
      validator: {
        validate: isPlainName,
        defaultMessage: () => "$property has a control character or half a character pair",
      },
    },
    { ...withOwnMessage({ message: MESSAGE_ID.entryNameCharacters }), each },
  );
}
