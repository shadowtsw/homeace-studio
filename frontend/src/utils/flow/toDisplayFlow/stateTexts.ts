import type { CatalogEntry, StateSource, ValueEditor } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { formatValue } from "../formatValue";
import { entityIdsOf } from "../valueEditors";
import type { Context, Raw } from "./context";
import type { FormulaTake } from "./formulaWay";
import { targetDomains } from "./targetChips";

const LIST_SEPARATOR = ", ";
/** Targets nobody can name the entities of here. */
const OPEN_TARGETS = ["area_id", "device_id", "floor_id", "label_id"] as const;

export type StatesTextOptions = {
  value: unknown;
  editor: ValueEditor | null;
  context: Context;
};

/**
 * One state or several in words, e.g. "Unter dem Horizont, nicht erreichbar".
 *
 * @returns null for a value that is no state.
 */
export function statesText({ value, editor, context }: StatesTextOptions): string | null {
  const of = editor?.type === "values" ? editor.stateOf : undefined;
  if (!of) return null;

  return asList(value)
    .map((item) => stateText({ value: item, of, context }))
    .join(LIST_SEPARATOR);
}

/** The name of the attribute a value names; null for a value that names none. */
export function attributeNameText({ value, editor, context }: StatesTextOptions): string | null {
  const of = editor?.type === "values" ? editor.attributeOf : undefined;
  if (!of || typeof value !== "string") return null;

  return context.attributeText({ attribute: value, of: { entityIds: of.entityIds } });
}

/** A state by its word; without one it reads like any other value: "ja" for true, "21,5" for 21.5. */
function stateText({
  value,
  of,
  context,
}: {
  value: unknown;
  of: StateSource;
  context: Context;
}): string {
  const { names: entityNames, texts } = context;
  const state = String(value);
  const word = context.stateText({ state, of });

  return word === state ? formatValue({ value, selector: null, entityNames, texts }) : word;
}

export type BlockStatesOptions = {
  raw: Raw;
  values: Raw;
  entry: CatalogEntry | undefined;
};

/**
 * Whose states the fields of a block are about: those of its target (old configs have the entity beside
 * it), or of any entity it can have.
 */
export function stateSourceOf({
  raw,
  values,
  entry,
  take,
}: BlockStatesOptions & { take?: FormulaTake }): StateSource {
  const places = [asRecord(raw.target), raw, values];
  const isOpen = places.some((place) => OPEN_TARGETS.some((part) => part in place));
  const named = places.map((place) => place.entity_id);

  return {
    entityIds: named.flatMap(entityIdsOf),
    domains: targetDomains(entry),
    ...(isOpen ? { isOpen } : {}),
    // An own script takes a value as it is
    ...(take === "asItIs" ? { isUnchecked: true } : {}),
  };
}
