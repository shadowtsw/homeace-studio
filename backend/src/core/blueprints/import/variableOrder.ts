// Copied from core/blueprints/import/variableOrder.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isInputRef, isRecord, own, type Raw } from "./tree";

/**
 * The order of a flow's variables. HA works them out from top to bottom, so one that reads another
 * has to stand below it. A recipe keeps the variables that only pass on an ingredient (bridges) apart
 * from the flow; this puts them back where the author had them (0.18, Fund 177).
 */
export const VARIABLE_LISTS = ["trigger_variables", "variables"] as const;
export type VariableList = (typeof VARIABLE_LISTS)[number];
/** The names of a list from top to bottom. */
export type VariableOrder = Partial<Record<VariableList, string[]>>;

/** The variables of a list as they stand in the body; none for a list that is no mapping. */
export function variablesOf(body: Raw, list: VariableList): Raw {
  const variables = own(body, list);
  return isRecord(variables) && !isInputRef(variables) ? variables : {};
}

/**
 * The order of the lists of `body` that `written`, the body HomeAce makes without knowing it, would
 * change; undefined when it changes none. So a blueprint made by HomeAce keeps nothing extra.
 */
export function changedOrder({
  body,
  written,
}: {
  body: Raw;
  written: Raw;
}): VariableOrder | undefined {
  const order: VariableOrder = {};
  for (const list of VARIABLE_LISTS) {
    const names = Object.keys(variablesOf(body, list));
    const isKept = Object.keys(variablesOf(written, list)).every(
      (name, index) => name === names[index],
    );
    if (!isKept) order[list] = names;
  }
  return Object.keys(order).length > 0 ? order : undefined;
}

/**
 * The variables of a list with `added` ones in it: each below the last variable that stood above it
 * (`names`), so also after others were added or deleted; first where the order does not name it, for
 * the variables behind it may read it.
 *
 * @example
 * insertVariables({ existing: { base: 20 }, added: { target: 1, lux: 2 }, names: ["base", "target"] })
 * // { lux: 2, base: 20, target: 1 }
 */
export function insertVariables({
  existing,
  added,
  names = [],
}: {
  existing: Raw;
  added: Raw;
  names?: readonly string[];
}): Raw {
  const values: Raw = { ...existing, ...added };
  const isPlaced = (name: string): boolean => names.includes(name);
  const result = Object.keys(added).filter((name) => !isPlaced(name));
  const newCount = result.length;
  result.push(...Object.keys(existing).filter((name) => !Object.hasOwn(added, name)));

  const above = new Set<string>();
  for (const name of names) {
    if (Object.hasOwn(added, name)) {
      const place = placeBelow(result, above);
      result.splice(place === 0 ? newCount : place, 0, name);
    }
    above.add(name);
  }
  return Object.fromEntries(result.map((name) => [name, values[name]]));
}

/** The place right below the last of these names; 0 when none is there. */
function placeBelow(names: readonly string[], above: ReadonlySet<string>): number {
  let place = names.length;
  while (place > 0 && !above.has(names[place - 1] ?? "")) place -= 1;
  return place;
}
