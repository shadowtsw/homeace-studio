import type { BlockChip, DisplayBlock, DisplayFlow } from "@/types/editor";
import { asList } from "@/utils/list";

type Parts = Pick<DisplayFlow, "triggers" | "conditions" | "actions">;

/**
 * The IDs a chip shows by name: what its editor picks, an entity or a helper among times of day.
 * Any other value is shown as it is written, also one that looks like an entity ID.
 */
function namedIdsOf(chip: BlockChip): unknown[] {
  const editor = chip.edit?.editor;
  const isByName =
    editor?.type === "entity" || (editor?.type === "rows" && editor.input === "time");

  return isByName ? asList(chip.edit?.value) : [];
}

/**
 * The fields that tell an entity apart whose full name another one has too (`BlockChip.sameNameId`,
 * `itemIds`); the chip itself when none of its names is double. A list without `items` (several
 * entities in a field that shows one text) stays as it is.
 */
export function withSameNameIds(chip: BlockChip, doubleNameIds: ReadonlySet<string>): BlockChip {
  const ids = namedIdsOf(chip);
  const doubleOf = (id: unknown): string | null =>
    typeof id === "string" && doubleNameIds.has(id) ? id : null;
  const [only] = ids;

  if (ids.length === 1) {
    const sameNameId = doubleOf(only);
    return sameNameId ? { ...chip, sameNameId } : chip;
  }
  if (chip.items?.length !== ids.length) return chip;

  const itemIds = ids.map(doubleOf);
  return itemIds.some((id) => id !== null) ? { ...chip, itemIds } : chip;
}

function markBlock(block: DisplayBlock, doubleNameIds: ReadonlySet<string>): DisplayBlock {
  return {
    ...block,
    chips: block.chips.map((chip) => withSameNameIds(chip, doubleNameIds)),
    branches: block.branches.map((branch) => ({
      ...branch,
      blocks: branch.blocks.map((inner) => markBlock(inner, doubleNameIds)),
    })),
  };
}

/**
 * Same name twice (0.17.3): every chip that names an entity whose full name another active one has
 * too gets that entity's ID, in all blocks at any depth. One place for all chips, whichever part
 * of the converter built them. Without such names the parts come back as they are.
 */
export function withSameNames<T extends Parts>(parts: T, doubleNameIds: ReadonlySet<string>): T {
  if (doubleNameIds.size === 0) return parts;
  const markAll = (blocks: DisplayBlock[]): DisplayBlock[] =>
    blocks.map((block) => markBlock(block, doubleNameIds));

  return {
    ...parts,
    triggers: markAll(parts.triggers),
    conditions: markAll(parts.conditions),
    actions: markAll(parts.actions),
  };
}
