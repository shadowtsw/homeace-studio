import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import type { HaCommandError } from "../ha/ha-command.error";
import { MESSAGE_ID } from "../messages/message-ids";
import type { EntryChanges } from "./entry.model";

/**
 * Rules for changes to HA's entity registry that entries (automations, scripts, scenes, helpers) and
 * plain entities share. Measured against HA 2025.8, 2026.11 and 2026.12 (docs/ha-compatibility.md).
 */

/** For `hidden_by` / `disabled_by`: only "user" is ours to set; null gives the switch back to HA. */
export function userFlag(isSet: boolean | undefined): "user" | null | undefined {
  if (isSet === undefined) return undefined;
  return isSet ? "user" : null;
}

/** HA's own reason, in its language. */
export function refused(error: HaCommandError): BadRequestException {
  return new BadRequestException(
    apiError({
      message: MESSAGE_ID.entryUpdateRefused,
      details: { params: { reason: error.message } },
    }),
  );
}

/**
 * The changes without the part HA's rule about areas can refuse: a new area, or taking the name away
 * from an entry that has one. Null when there is neither.
 */
export function withoutAreaRule(changes: EntryChanges): EntryChanges | null {
  const { areaId, name, ...rest } = changes;
  if (!areaId && name !== null) return null;

  return {
    ...rest,
    ...(areaId || areaId === undefined ? {} : { areaId }),
    ...(name === null || name === undefined ? {} : { name }),
  };
}

/**
 * A blank name or icon means "back to the default", which HA expects as null. HA would take an empty
 * text as a name and count it as "no name of its own" (then refuse an area), so it never gets one.
 */
export function normalizeChanges(changes: EntryChanges): EntryChanges {
  const blankToNull = (value: string | null | undefined): string | null | undefined =>
    value === undefined ? undefined : value?.trim() || null;

  return {
    ...changes,
    name: blankToNull(changes.name),
    icon: blankToNull(changes.icon),
    aliases: changes.aliases === undefined ? undefined : cleanAliases(changes.aliases),
  };
}

/** Trimmed, no blanks, each name once (ignoring case), in the given order. */
export function cleanAliases(aliases: string[]): string[] {
  const seen = new Set<string>();

  return aliases
    .map((alias) => alias.trim())
    .filter((alias) => {
      const key = alias.toLocaleLowerCase();
      if (!alias || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Whether any field is set; undefined means "leave as it is". */
export function hasChanges(changes: object): boolean {
  return Object.values(changes).some((value) => value !== undefined);
}
