import type { DisplayBlock } from "@/types/editor";

/** A trigger whose ID is given here: it shows its ID, or has "ID" behind "+ Option". */
const hasOwnId = ({ idChip, addable }: DisplayBlock): boolean =>
  [idChip?.edit, ...addable].some((edit) => edit?.triggerId?.kind === "trigger");

/**
 * The line under a device block, which is changed in HA. A trigger's ID is the one thing that is
 * given here (0.17.0, G2), so its line says that too; "Warten bis" and conditions have none.
 */
export const deviceHintKey = (block: DisplayBlock): string =>
  hasOwnId(block) ? "flow.deviceTriggerHint" : "flow.deviceHint";
