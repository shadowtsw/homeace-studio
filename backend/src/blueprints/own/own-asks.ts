import { FIELD_KIND } from "../../core/blueprints/import/blueprintFormat";
import { own, type Raw } from "../../core/blueprints/import/tree";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { idAsksIn, triggerIdsIn } from "../../core/flow/triggerIdAsks";

/**
 * Which trigger IDs the own steps of an automation ask for (0.17.3, Session 140): the steps and
 * conditions it put into the places of an own blueprint keep an ID as text. Renamed or deleted in
 * the blueprint, they never pass again, without a word from HA. The editor names such automations
 * before the change, the plan before saving. Read from the stored values only, never from states.
 */

/** One place of an automation, by the ingredient's key; `readsAny`: a formula reads some ID. */
export type PlaceAsk = { key: string; ids: string[]; readsAny?: boolean };

/** An automation on the main file whose places ask for IDs. */
export type FlowAsks = { entityId: string; places: PlaceAsk[] };

/** Places whose steps can ask: conditions and actions ("Wenn", "Je nachdem" …). */
const ASKING_KINDS: ReadonlySet<string> = new Set(["condition", "action"]);
/** A place for own triggers: their IDs are the automation's own. */
const TRIGGER_KIND = "trigger";

const placesOf = (recipe: Recipe, kinds: ReadonlySet<string>) =>
  recipe.ingredients.filter(
    (item) => item.field === FIELD_KIND.slot && kinds.has(item.selector.kind),
  );

/**
 * What the places of `recipe` ask for in these values. An ID a trigger of the automation's own
 * places has is left out: that trigger keeps it whatever the blueprint does.
 */
export function asksOf(recipe: Recipe, input: Raw): PlaceAsk[] {
  const ownIds = new Set(
    placesOf(recipe, new Set([TRIGGER_KIND])).flatMap((item) => triggerIdsIn(own(input, item.key))),
  );
  return placesOf(recipe, ASKING_KINDS).flatMap((item): PlaceAsk[] => {
    const { ids, readsAny } = idAsksIn(own(input, item.key));
    const asked = ids.filter((id) => !ownIds.has(id));
    if (asked.length === 0 && !readsAny) return [];
    return [{ key: item.key, ids: asked, ...(readsAny && { readsAny }) }];
  });
}

/** The own IDs of a recipe's triggers (`triggers`, or `trigger` before HA 2024.10). */
export function recipeTriggerIds(recipe: Recipe): Set<string> {
  const { flow } = recipe;
  return new Set(triggerIdsIn(flow.triggers ?? flow.trigger));
}

/**
 * The IDs `asks` name that a trigger of the version so far has and no trigger of the next one:
 * those steps run now and never after saving. Only places the next version still has (a place that
 * goes is said as lost steps already); nothing for a formula that names no ID.
 */
export function lostAsks({
  asks,
  now,
  next,
}: {
  asks: readonly PlaceAsk[];
  now: Recipe;
  next: Recipe;
}): PlaceAsk[] {
  const had = recipeTriggerIds(now);
  const has = recipeTriggerIds(next);
  const kept = new Set(placesOf(next, ASKING_KINDS).map((item) => item.key));
  return asks.flatMap(({ key, ids }): PlaceAsk[] => {
    const lost = ids.filter((id) => had.has(id) && !has.has(id));
    return kept.has(key) && lost.length > 0 ? [{ key, ids: lost }] : [];
  });
}
