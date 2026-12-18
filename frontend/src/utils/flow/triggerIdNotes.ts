import type { ConfigPath, DisplayFlow } from "@/types/editor";

import { readsId } from "./ownTriggerIds";
import { triggerEntries } from "./toDisplayFlow/triggerIds";
import { triggerIdPicks, type TriggerIdNameOf } from "./triggerIdChoices";

/**
 * What the window of a trigger ID or of "Ausgelöst durch" says about what is typed or picked right
 * now, before "Übernehmen" (Session 108, findings 2 and 7). Only said: HA takes both.
 */

/**
 * The sentences of the other triggers that have one of these IDs: HA takes the same ID twice, and
 * every "Ausgelöst durch" that asks for it then lets all of them through.
 */
export function othersWithId({
  flow,
  triggerPath,
  ids,
}: {
  flow: DisplayFlow;
  triggerPath: ConfigPath;
  ids: readonly string[];
}): string[] {
  const own = triggerPath.join(".");

  return triggerEntries(flow.triggers)
    .filter(({ id, path }) => id !== null && ids.includes(id) && path.join(".") !== own)
    .map((entry) => entry.sentence);
}

/**
 * The numbers the picked triggers have as their ID now and lose, while a formula reads the ID
 * (`trigger.id == '0'`): formulas are never rewritten (review K1).
 */
export function numbersInFormulas({
  flow,
  nameOf,
  picked,
}: {
  flow: DisplayFlow;
  nameOf?: TriggerIdNameOf;
  picked: readonly string[];
}): string[] {
  if (!readsAnyId(flow)) return [];

  return triggerIdPicks({ flow, nameOf }).flatMap(({ entry, value, isNew }) =>
    isNew && entry.id !== null && picked.includes(value) ? [entry.id] : [],
  );
}

/** Does a formula of the flow read the trigger's ID? */
export const readsAnyId = (flow: DisplayFlow): boolean =>
  flow.triggerIdUse?.formulas.some(readsId) ?? false;
