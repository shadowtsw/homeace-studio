import type {
  BlockChip,
  DisplayBlock,
  DisplayFlow,
  EntityOption,
  StateSource,
} from "@/types/editor";

import { missingOptionOf } from "./knownOptions";
import { mapChips } from "./quietChips";

/** Whose options a chip's value has to be among; null for every other chip. */
function optionsOf(chip: BlockChip): StateSource | null {
  // An ingredient's place shows its name; its value is the one of the blueprint's user
  if (chip.input !== undefined || chip.isMissing) return null;

  const editor = chip.edit?.editor;
  if (editor?.type !== "values" || !editor.isOwnOnly || !editor.isSingle) return null;

  return editor.stateOf ?? null;
}

type MarkOptions = {
  entities: EntityOption[];
  /** HA's word for a state, as the chip itself shows it. */
  stateText: (options: { state: string; of: StateSource }) => string;
};

function markChip({ chip, entities, stateText }: MarkOptions & { chip: BlockChip }): BlockChip {
  const of = optionsOf(chip);
  const missing = of ? missingOptionOf({ value: chip.edit?.value, of, entities }) : null;
  if (!of || !missing) return chip;

  const value = stateText({ state: missing.value, of });
  return { ...chip, optionGap: { value, name: missing.name } };
}

function markBlock({ block, ...options }: MarkOptions & { block: DisplayBlock }): DisplayBlock {
  return {
    ...block,
    ...mapChips(block, (chip) => markChip({ chip, ...options })),
    branches: block.branches.map((branch) => ({
      ...branch,
      blocks: branch.blocks.map((inner) => markBlock({ block: inner, ...options })),
    })),
  };
}

function blockHasOptions(block: DisplayBlock): boolean {
  return (
    block.chips.some((chip) => optionsOf(chip) !== null) ||
    block.branches.some((branch) => branch.blocks.some(blockHasOptions))
  );
}

/** Whether a flow has values that are options of their targets (then it needs the entity list). */
export function hasOptionChips(flow: DisplayFlow): boolean {
  return flow.actions.some(blockHasOptions);
}

/**
 * Marks every value the targets of its action do not have, e.g. an option a selection lost. Nothing
 * while the entity list is not loaded.
 */
export function markUnknownOptions({
  flow,
  ...options
}: MarkOptions & { flow: DisplayFlow }): DisplayFlow {
  if (options.entities.length === 0) return flow;

  return { ...flow, actions: flow.actions.map((block) => markBlock({ block, ...options })) };
}
