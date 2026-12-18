import type { DisplayBlock } from "@/types/editor";

/**
 * Why the block menu cannot change something a click would otherwise overwrite (0.17.0, G3):
 * `shortForm` (the item has no room for it), `enabledFormula`, or `enabledInput` with the name of the
 * blueprint's ingredient.
 */
export type MenuLock =
  { kind: "shortForm" | "enabledFormula" } | { kind: "enabledInput"; name: string };

/** Why "Deaktivieren" stands grey; null where it works. */
export function toggleLockOf(block: DisplayBlock): MenuLock | null {
  const { enabledChip } = block;
  if (block.isShortForm) return { kind: "shortForm" };
  if (!enabledChip) return null;

  return enabledChip.input === undefined
    ? { kind: "enabledFormula" }
    : { kind: "enabledInput", name: enabledChip.text };
}

/** Why "Beschreibung" stands grey; null where it works. */
export const describeLockOf = (block: DisplayBlock): MenuLock | null =>
  block.isShortForm ? { kind: "shortForm" } : null;
