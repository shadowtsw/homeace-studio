import type { BlockChip, DisplayBlock } from "@/types/editor";

import { blocksInside } from "./foldState";

/**
 * What a folded block keeps visible at its head: a value missing inside, or something used that is
 * not there any more (an entity, an ID no trigger has).
 */
export type FoldMarks = { hasMissing: boolean; hasGone: boolean };

/**
 * „Kein Auslöser hat die ID „abend““: the condition has its value, only no trigger has it any more.
 * Nothing is left to fill in, so it is not "Wert fehlt" (Session 108, finding 11).
 */
const asksForLostId = (chip: BlockChip): boolean => Boolean(chip.isMissing && chip.isSentence);

export function foldMarks(block: DisplayBlock): FoldMarks {
  const chips = blocksInside(block).flatMap((child) => child.chips);

  return {
    hasMissing: chips.some((chip) => chip.isMissing && !asksForLostId(chip)),
    hasGone: chips.some((chip) => chip.isGone || asksForLostId(chip)),
  };
}
