import { toggleItem } from "@/utils/list";

/** HA's two words for "every entity" and "no entity" (`cv.comp_entity_ids`); they stand alone. */
const MATCH_WORDS = ["all", "none"];

/** Whether an `entity_id` item is one of HA's words for every or no entity. */
export const isMatchWord = (item: string): boolean => MATCH_WORDS.includes(item.toLowerCase());

/** The app's words for them (`picker.matchWords`, Fund 64): „Alle Entitäten“, „Keine Entität“. */
export type MatchWords = { all: string; none: string };

/**
 * Entity names with the app's words for `all` and `none` (0.17.3, Session 140, owner 22.12.: the
 * same word on a chip and a tile as in the picker). Only for `entity_id`: an area may be called
 * "all".
 */
export function withMatchWords(
  names: Readonly<Record<string, string>>,
  words: MatchWords | undefined,
): Record<string, string> {
  return words ? { ...names, ...words, ALL: words.all, NONE: words.none } : { ...names };
}

/**
 * One more entity ticked or unticked in a list. HA reads `entity_id: all` only on its own, never
 * in a list with entities (`["all", "light.x"]` is refused), so a lamp chosen next to it takes
 * its place, and the picker shows "all" unticked.
 */
export function toggleEntity({ items, item }: { items: string[]; item: string }): string[] {
  if (items.includes(item) || isMatchWord(item)) return toggleItem({ items, item });
  return toggleItem({ items: items.filter((other) => !isMatchWord(other)), item });
}

/** A pick in the chip window: entities keep `all` alone, anything else toggles like a list. */
export function togglePick({
  items,
  item,
  type,
}: {
  items: string[];
  item: string;
  type: string;
}): string[] {
  return type === "entity" ? toggleEntity({ items, item }) : toggleItem({ items, item });
}
