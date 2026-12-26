import type { DisplayBlock, DisplayFlow } from "@/types/editor";
import { quietChipsOf } from "@/utils/flow/quietChips";

/** Every place of an ingredient in a flow, in the order the view shows them (blocks and chips). */
export type RecipePlace = { key: string; blockId: string; isLane?: true };

/** The places of the ingredients, top to bottom: chips, formulas and slots. */
export function placesIn(flow: DisplayFlow): RecipePlace[] {
  const places: RecipePlace[] = [];
  const visit = (block: DisplayBlock): void => {
    if (block.slot) places.push({ key: block.slot, blockId: block.id, isLane: true });
    // A trigger's ID and `enabled` may be ingredients too (0.17.0, G2 and G3)
    for (const item of [...block.chips, ...block.defaults, ...quietChipsOf(block)]) {
      if (item.input) places.push({ key: item.input, blockId: block.id });
      for (const key of item.formula ?? []) places.push({ key, blockId: block.id });
    }
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
  return places;
}

/** How many steps a flow shows, branches included (for "Ablauf · 12 Schritte"). */
export function countBlocks(flow: DisplayFlow): number {
  const count = (blocks: DisplayBlock[]): number =>
    blocks.reduce(
      (sum, block) =>
        sum + 1 + block.branches.reduce((inner, branch) => inner + count(branch.blocks), 0),
      0,
    );
  return count(flow.triggers) + count(flow.conditions) + count(flow.actions);
}
