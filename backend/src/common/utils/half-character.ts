import { BadRequestException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { isWellFormedText } from "../../core/blueprints/import/tree";

/**
 * Where a payload for HA holds a text with half a character pair (a lone surrogate), as a dotted
 * path ("icon", "data.0.name"); null when every text and key is whole. HA reads JSON strictly and
 * answers such a text on its WebSocket by dropping the whole connection, on REST with a 400.
 *
 * @example halfCharacterPath({ icon: "mdi:x\ud800" }) // "icon"
 * @example halfCharacterPath({ name: "Küche 😀" }) // null
 */
export function halfCharacterPath(value: unknown, path = ""): string | null {
  if (typeof value === "string") return isWellFormedText(value) ? null : path;
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const found = halfCharacterPath(item, join(path, String(index)));
      if (found !== null) return found;
    }
    return null;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (!isWellFormedText(key)) return join(path, "?");
      const found = halfCharacterPath(item, join(path, key));
      if (found !== null) return found;
    }
  }
  return null;
}

/**
 * @throws BadRequestException `VALIDATION_FAILED` naming the field, before anything reaches HA.
 */
export function requireWholeCharacters(payload: unknown): void {
  const path = halfCharacterPath(payload);
  if (path === null) return;

  throw new BadRequestException(
    apiError({
      message: MESSAGE_ID.validationFailed,
      details: { fields: [{ field: path, message: MESSAGE_ID.invalidValue }] },
    }),
  );
}

function join(path: string, key: string): string {
  return path === "" ? key : `${path}.${key}`;
}
