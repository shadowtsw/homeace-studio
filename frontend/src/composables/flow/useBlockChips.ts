import { inject } from "vue";

import { RECIPE_MARKS } from "@/components/blueprints/recipe/recipeMarks";
import { FLOW_EDITING } from "@/components/flow/flowEditing";
import type { BlockChip, DisplayBlock } from "@/types/editor";

/**
 * What the chips and places of one flow block do: how a place looks, whether a chip can be edited,
 * and what a click on a chip opens. The flow editor (FLOW_EDITING) and the blueprint marks
 * (RECIPE_MARKS) are provided from above; both are missing when a block is rendered on its own.
 */
export function useBlockChips(block: () => DisplayBlock) {
  const editing = inject(FLOW_EDITING, null);
  const marks = inject(RECIPE_MARKS, null);

  /** A place lights up with its marked ingredient; an open required one says it needs a value. */
  function placeClass(key: string): Record<string, boolean> {
    return {
      "flow-place--marked": marks?.marked.value === key,
      "flow-place--open": Boolean(marks?.isOpen?.(key)),
      "flow-place--filled":
        marks?.valueText?.(key) !== undefined && marks?.valueText?.(key) !== null,
    };
  }

  /** Where the chip's value sits in the config; tells the chips of a block apart. */
  function pathOf(chip: BlockChip): string | undefined {
    return chip.edit?.path.join(".");
  }

  function isChipEditable(chip: BlockChip): boolean {
    // An own blueprint keeps its formulas as they are (0.17 scene E2: only readable)
    if (marks?.isAuthoring && chip.edit?.editor.type === "template") return false;
    return Boolean(editing?.isEditable.value && chip.edit);
  }

  /** The path of a fixed value an own blueprint can open as an ingredient; null for others. */
  function fixedOf(chip: BlockChip): string | null {
    const path = pathOf(chip);
    return path && marks?.isFixed?.(path) ? path : null;
  }

  function openChip({ chip, event }: { chip: BlockChip; event: MouseEvent }): void {
    const anchor = event.currentTarget as HTMLElement;
    // A thing in an own blueprint: "welche Zutat?" instead of an entity of this home
    if (marks?.askThing && chip.edit && marks.askThing({ edit: chip.edit, anchor })) return;
    const fixed = fixedOf(chip);
    if (fixed) marks?.pickFixed?.({ path: fixed, blockId: block().id });
    if (!editing || !chip.edit || !isChipEditable(chip)) return;

    editing.openEditor({ edit: chip.edit, anchor });
  }

  return { placeClass, pathOf, isChipEditable, fixedOf, openChip };
}
