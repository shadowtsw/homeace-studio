import type { BlockChip, DisplayBlock, DisplayFlow } from "@/types/editor";

type Parts = Pick<DisplayFlow, "triggers" | "conditions" | "actions">;

function mapBlock(block: DisplayBlock, change: (chip: BlockChip) => BlockChip): DisplayBlock {
  return {
    ...block,
    chips: block.chips.map(change),
    branches: block.branches.map((branch) => ({
      ...branch,
      blocks: branch.blocks.map((inner) => mapBlock(inner, change)),
    })),
  };
}

/**
 * Walks every chip of the blocks of a flow, at any depth (branches inside branches), and gives
 * back the parts with the chips `change` returns. The one tree walk for the passes that mark chips
 * (gone entities, same names), so none of them copies it.
 */
export function mapChips<T extends Parts>(parts: T, change: (chip: BlockChip) => BlockChip): T {
  const mapAll = (blocks: DisplayBlock[]): DisplayBlock[] =>
    blocks.map((block) => mapBlock(block, change));

  return {
    ...parts,
    triggers: mapAll(parts.triggers),
    conditions: mapAll(parts.conditions),
    actions: mapAll(parts.actions),
  };
}
