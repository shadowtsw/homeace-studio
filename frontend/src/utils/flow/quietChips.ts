import type { BlockChip, DisplayBlock } from "@/types/editor";

/**
 * What the quiet line under a block's sentence says besides the fields at HA's default, also where
 * the flow is only read: the formula of `enabled` (0.17.0, G3) and a trigger's ID (0.17.0, G2).
 */
export function quietChipsOf(block: DisplayBlock): BlockChip[] {
  return [block.enabledChip, block.idChip].filter((chip) => chip !== undefined);
}

type ChangeChip = (chip: BlockChip) => BlockChip;

/** These chips changed, for a block that carries them on. */
export function mapQuietChips(
  { enabledChip, idChip }: DisplayBlock,
  change: ChangeChip,
): Pick<DisplayBlock, "enabledChip" | "idChip"> {
  return {
    ...(enabledChip ? { enabledChip: change(enabledChip) } : {}),
    ...(idChip ? { idChip: change(idChip) } : {}),
  };
}

/** Every chip of a block changed: its sentence and its quiet line. */
export const mapChips = (
  block: DisplayBlock,
  change: ChangeChip,
): Pick<DisplayBlock, "chips" | "defaults" | "enabledChip" | "idChip"> => ({
  chips: block.chips.map(change),
  defaults: block.defaults.map(change),
  ...mapQuietChips(block, change),
});
