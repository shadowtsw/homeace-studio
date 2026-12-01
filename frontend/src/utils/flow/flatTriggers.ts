import type { DisplayBlock } from "@/types/editor";

/**
 * The triggers of a flow in the order HA counts them: those in a list one after the other, disabled
 * ones included. A list itself has no number.
 */
export function flatTriggers(triggers: DisplayBlock[]): DisplayBlock[] {
  // Of all triggers only a list has a branch
  return triggers.flatMap((block) => {
    const [branch] = block.branches ?? [];

    return branch ? branch.blocks : [block];
  });
}
