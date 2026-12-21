import type { BlockChip } from "@/types/editor";
import { isRecord } from "@/utils/record";

import { DURATION_FIELDS } from "../valueEditors";
import { missingChips, valueChips, type ClassicFields } from "./classicChips";
import { join, type Context, type Raw } from "./context";

const isNoValue = (value: unknown): boolean => value === null || value === "";

/**
 * The values of a hand-made block, then the chips that ask for one: for a required field that is
 * empty, and for one an own blueprint's "Fest" left without a value (0.17.0, `missingPaths`): `null`
 * stands there, and without a chip only "Verwerfen" helped. A `null` elsewhere stays as HA has it.
 */
export function classicValues({
  required = [],
  ...classic
}: ClassicFields & { required?: string[] }): BlockChip[] {
  const { raw, fields, id, context } = classic;
  const empty = fields.filter(
    (field) => isNoValue(raw[field]) && context.missingPaths.has(join(id, field)),
  );
  const missing = [...new Set([...required, ...empty])];
  // Asked for as if not set, so the field of its kind opens
  const set = Object.fromEntries(Object.entries(raw).filter(([field]) => !empty.includes(field)));

  const asking = missingChips({ ...classic, raw: set, fields: missing }).map((chip) => {
    const isEmpty = empty.includes(String(chip.edit?.path.at(-1)));
    // Still the `null` that stands there: the place has its tile under "Fest eingestellt"
    return isEmpty && chip.edit
      ? { ...chip, edit: { ...chip.edit, value: null, isAsked: true } }
      : chip;
  });

  const given = fields.filter((field) => !empty.includes(field));
  const shown = withoutWaitingParts({ ...classic, fields: given });
  return [
    ...valueChips({ ...classic, raw: shown, fields: given }),
    ...placeParts({ ...classic, fields: given }),
    ...asking,
  ];
}

type PartOptions = { field: string; part: unknown; context: Context };

/** An ingredient of a recipe as a part of a duration (`delay: {hours: 1, minutes: !input x}`). */
function isPlacePart({ field, part, context }: PartOptions): boolean {
  return DURATION_FIELDS.has(field) && context.isPlace(part);
}

/**
 * A value an own blueprint waits for a part of (`delay: {hours: 0, minutes: !input x}`): made fixed
 * without a value (Fund 89), or the part is an ingredient (Fund 91). The part is left out like a
 * value not set, never "null min"; the field that asks for it (`withMissingFields`) or the chip of
 * the ingredient (`placeParts`) stands beside. With only zeros left the value has no chip, as one not
 * set at all: „Warten 1 h [Lange Minuten]“, „Warten [Lange Minuten]“.
 */
function withoutWaitingParts({ raw, fields, id, context }: ClassicFields): Raw {
  const shown: Raw = { ...raw };
  for (const field of fields) {
    const value = raw[field];
    if (!isRecord(value)) continue;
    const isWaiting = (part: string): boolean =>
      isPlacePart({ field, part: value[part], context }) ||
      (isNoValue(value[part]) && context.missingPaths.has(join(join(id, field), part)));
    const left = Object.entries(value).filter(([part]) => !isWaiting(part));
    if (left.length === Object.keys(value).length) continue;
    const isNothing = left.every(([, part]) => part === 0 || isNoValue(part));
    shown[field] = isNothing ? undefined : Object.fromEntries(left);
  }
  return shown;
}

/** Each ingredient among the parts of a duration as a chip of its own; the recipe names it. */
function placeParts({ raw, fields, context }: ClassicFields): BlockChip[] {
  return fields.flatMap((field) => {
    const value = raw[field];
    if (!isRecord(value)) return [];
    return Object.values(value)
      .filter((part) => isPlacePart({ field, part, context }))
      .map((part): BlockChip => ({ kind: "value", text: String(part) }));
  });
}
