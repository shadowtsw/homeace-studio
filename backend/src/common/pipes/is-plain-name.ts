import { BadRequestException } from "@nestjs/common";
import { ValidateBy } from "class-validator";

import { isPlainName, plainNameOf } from "../../core/entries/plainName";
import { apiError } from "../api/api-response";
import { MESSAGE_ID } from "../../messages/message-ids";
import { withOwnMessage, type OwnMessage } from "./validation-errors";

/**
 * A name that is written into a file or the registry of HA (an entry's name, a new automation,
 * scene or helper, an area, a label, a folder path): no control character and no half of a
 * character pair (core `isPlainName`), refused with words of its own (`400 ENTRY_NAME_CHARACTERS`).
 * Null and missing stay allowed (`@IsOptional`, `@ValidateIf`).
 *
 * @param each - Every name of a list.
 * @param folder - A folder path: "target" is a folder that is there already (something goes into
 *   it), "parent" one whose last part is the new name. A character in a folder that is there names
 *   that folder (`400 ENTRY_FOLDER_CHARACTERS`).
 */
export function IsPlainName({
  each = false,
  folder,
}: { each?: boolean; folder?: "target" | "parent" } = {}): PropertyDecorator {
  const own: OwnMessage = { message: MESSAGE_ID.entryNameCharacters };
  if (folder) own.of = (value) => folderMessage({ value, folder }) ?? own;

  return ValidateBy(
    {
      name: "isPlainName",
      validator: {
        validate: isPlainName,
        defaultMessage: () => "$property has a control character or half a character pair",
      },
    },
    { ...withOwnMessage(own), each },
  );
}

/** The words naming the folder that has the character; undefined when the new name has it. */
function folderMessage({
  value,
  folder,
}: {
  value: unknown;
  folder: "target" | "parent";
}): OwnMessage | undefined {
  if (typeof value !== "string") return undefined;

  const parts = value.split("/");
  const there = folder === "parent" ? parts.slice(0, -1) : parts;
  const bad = there.find((part) => !isPlainName(part));
  if (bad === undefined) return undefined;

  return { message: MESSAGE_ID.entryFolderCharacters, params: { name: plainNameOf(bad).trim() } };
}

/**
 * Refuses a list of names with a new one that has a control character or half a character pair
 * (`400 ENTRY_NAME_CHARACTERS`). Names HA has already stay allowed, also with one: the forms send
 * the aliases as a whole list, and a tab in an old alias must not block the other fields (owner,
 * way A as for labels, 0.18.0). A kept one may come back trimmed (`cleanAliases`).
 *
 * @param next - The names it would have.
 * @param current - The names it has in HA now, read from HA, never from the request; HA's null
 *   (the name itself) is skipped.
 * @throws BadRequestException `ENTRY_NAME_CHARACTERS`.
 */
export function requireNewNamesPlain({
  next,
  current,
}: {
  next: readonly string[];
  current: readonly (string | null)[] | undefined;
}): void {
  const kept = new Set(
    (current ?? []).flatMap((name) => (typeof name === "string" ? [name, name.trim()] : [])),
  );

  if (next.every((name) => kept.has(name) || isPlainName(name))) return;

  throw new BadRequestException(apiError({ message: MESSAGE_ID.entryNameCharacters }));
}
