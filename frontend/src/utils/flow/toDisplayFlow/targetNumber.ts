import type { CatalogEntry, StateSource, ValueEditor } from "@/types/editor";
import { asRecord } from "@/utils/record";

import { NUMBER_TEXT } from "../valueEditors";
import type { Raw } from "./context";
import { stateSourceOf } from "./stateTexts";

/**
 * Actions that set the value of a number entity, and their field for it (0.18, Fund 88). HA calls it
 * a text for `number.set_value` and names bounds no helper has for `input_number.set_value`; what the
 * entity takes says the entity itself (`EntityOption.limits`).
 */
const VALUE_FIELDS: Readonly<Record<string, string>> = {
  "number.set_value": "value",
  "input_number.set_value": "value",
};

/** Marks the selector of such a field, beside HA's own options; its entities, null for a whole area. */
const TARGET = "homeace_target";
/** Targets nobody can name the entities of here. */
const OPEN_TARGETS = ["area_id", "device_id", "floor_id", "label_id"] as const;

type TargetNumberOptions = {
  /** The action, e.g. "number.set_value". */
  key: string;
  raw: Raw;
  /** The fields of the action (`data`). */
  values: Raw;
  entry: CatalogEntry | undefined;
};

/** The action's description with its value as a number of its target; every other one as it is. */
export function withTargetNumber({
  key,
  raw,
  values,
  entry,
}: TargetNumberOptions): CatalogEntry | undefined {
  const name = VALUE_FIELDS[key];
  const field = name ? entry?.fields[name] : undefined;
  if (!entry || !name || !field) return entry;

  const places = [asRecord(raw.target), raw, values];
  const isOpen = places.some((place) => OPEN_TARGETS.some((part) => part in place));
  const of: StateSource | null = isOpen
    ? null
    : { entityIds: stateSourceOf({ raw, values, entry }).entityIds };
  const selector = { number: { mode: "box", [TARGET]: of } };

  return { ...entry, fields: { ...entry.fields, [name]: { ...field, selector } } };
}

/**
 * The number field of such a value, which asks its target for the bounds. A number written as text
 * ("21.5") opens in it as well. Null for a formula, another text and every other field: they are
 * edited as before.
 */
export function targetNumberEditor({
  selector,
  value,
}: {
  selector: Record<string, unknown> | null | undefined;
  value: unknown;
}): ValueEditor | null {
  const options = asRecord(selector?.number);
  const isNumber =
    value === undefined ||
    typeof value === "number" ||
    (typeof value === "string" && NUMBER_TEXT.test(value));
  if (!(TARGET in options) || !isNumber) return null;

  const limitsOf = options[TARGET] as StateSource | null;
  return { type: "number", ...(limitsOf ? { limitsOf } : {}) };
}
