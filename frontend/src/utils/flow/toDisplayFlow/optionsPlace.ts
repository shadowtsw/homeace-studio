import { asRecord, isRecord } from "@/utils/record";

import { COMMON_KEYS } from "./commonKeys";
import { join, type Raw } from "./context";

/** Where newer versions of HA keep the fields of a trigger or condition. */
export const OPTIONS_KEY = "options";

/** The key that names the kind; a condition's fields are read together with it. */
const CONDITION_KEY = "condition";

export type FieldPlace = { values: Raw; id: string };

/**
 * Where a classic trigger or condition has its fields: beside its kind, or under `options`, which
 * newer versions of HA take for all of them (sun, zone, calendar …). They are read and changed where
 * they stand. Null for a mix of both, which HA refuses: HomeAce then leaves the block alone.
 */
export function placeOfFields({ raw, id }: { raw: Raw; id: string }): FieldPlace | null {
  if (!(OPTIONS_KEY in raw)) return { values: raw, id };

  const isMixed = Object.keys(raw).some((key) => !COMMON_KEYS.has(key));
  if (isMixed) return null;

  const kind = CONDITION_KEY in raw ? { [CONDITION_KEY]: raw[CONDITION_KEY] } : {};
  return { values: { ...kind, ...asRecord(raw[OPTIONS_KEY]) }, id: join(id, OPTIONS_KEY) };
}

/** A block's config with its fields at the top, wherever they stand. */
export function fieldsOf(raw: unknown): Raw {
  const record = asRecord(raw);
  const options = record[OPTIONS_KEY];

  return isRecord(options) ? { ...record, ...options } : record;
}
