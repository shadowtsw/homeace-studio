import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { FlowAsks, OwnAsk } from "@/types/ownPlan";

export type { OwnAsk };

/** Who asks for one ID, and who reads some ID in a formula without naming one. */
export type AsksFor = {
  asking: { flows: string[]; places: string[] };
  reading: { flows: string[]; places: string[] };
};

/**
 * The answer of `GET …/own/asks` by names: the automation's name, the place's name in the recipe
 * being edited. A place the recipe no longer has is left out (its steps are lost anyway, the plan
 * says so). Sorted by the automation's name, as the app lists automations.
 */
export function namedAsks({
  asks,
  recipe,
  nameOf,
}: {
  asks: readonly FlowAsks[];
  recipe: Recipe;
  nameOf: (entityId: string) => string;
}): OwnAsk[] {
  const places = new Map(recipe.ingredients.map((item) => [item.key, item.name]));
  return asks
    .flatMap(({ entityId, places: asked }) =>
      asked.flatMap(({ key, ids, readsAny }): OwnAsk[] => {
        const place = places.get(key);
        return place === undefined
          ? []
          : [{ flow: nameOf(entityId), place, ids, readsAny: readsAny === true }];
      }),
    )
    .sort((a, b) => a.flow.localeCompare(b.flow));
}

const unique = (texts: string[]): string[] => [...new Set(texts)];

/** The words for {@link ownAskLines} (`TriggerIdTexts`). */
type AskWords = {
  ownAsks: (flows: string[], places: string[], id: string) => string;
  ownReads: (flows: string[], places: string[], id: string) => string;
};

/**
 * What renaming the ID or deleting its trigger means for own steps: who asks for it by name, who
 * reads some ID in a formula; nothing when nobody does. One form for the ID's window and "Löschen".
 */
export function ownAskLines(asks: readonly OwnAsk[], id: string, words: AskWords): string[] {
  const { asking, reading } = asksFor(asks, id);
  return [
    asking.flows.length > 0 ? words.ownAsks(asking.flows, asking.places, id) : "",
    reading.flows.length > 0 ? words.ownReads(reading.flows, reading.places, id) : "",
  ].filter(Boolean);
}

/** Who asks for `id` by name, and who reads some ID in a formula (not counted twice). */
export function asksFor(asks: readonly OwnAsk[], id: string): AsksFor {
  const asking = asks.filter((item) => item.ids.includes(id));
  const flows = new Set(asking.map((item) => item.flow));
  const reading = asks.filter((item) => item.readsAny && !flows.has(item.flow));
  return {
    asking: {
      flows: unique(asking.map((item) => item.flow)),
      places: unique(asking.map((item) => item.place)),
    },
    reading: {
      flows: unique(reading.map((item) => item.flow)),
      places: unique(reading.map((item) => item.place)),
    },
  };
}
