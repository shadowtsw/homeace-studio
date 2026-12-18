import type { BlockChip, DisplayBlock, WholePart } from "@/types/editor";
import { asList } from "@/utils/list";
import { isRecord } from "@/utils/record";

import { enabledStateOf } from "../enabledState";
import type { Context, Raw } from "./context";

/**
 * What HA takes in a form HomeAce cannot change: shown, and never replaced by a click (0.17.0, G3).
 * That is a formula for `enabled`, for a whole `target`, `data` or `options`, and an item of a list
 * that is no mapping (the short form of a template condition, a list of steps in a list).
 */

/** The label of each part that can be one formula (`flow.labels`). */
const WHOLE_LABEL: Record<WholePart, string> = {
  target: "whole_target",
  data: "whole_data",
  options: "whole_options",
};

/** A value that is no text as one line, so nothing of it stays unsaid. */
const asLine = (value: unknown): string =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "");

/**
 * The block with what its item holds beside the values the editor knows: the formula of `enabled`,
 * and whether the item has room for `enabled` and `alias` at all.
 */
export function withKeptItem({
  block,
  raw,
  context,
}: {
  block: DisplayBlock;
  raw: unknown;
  context: Context;
}): DisplayBlock {
  if (!isRecord(raw)) {
    // "Technische Details" of one HomeAce does not know show the item itself, not an empty mapping
    return { ...block, isShortForm: true, ...(block.isUnknown ? { raw } : {}) };
  }
  if (enabledStateOf(raw.enabled) !== "formula") return block;

  const enabledChip: BlockChip = {
    kind: "value",
    label: context.texts.labels.enabled ?? "enabled",
    text: asLine(raw.enabled),
  };
  return { ...block, enabledChip };
}

/** The key of the config and the part it stands for ("data_template" is "data" as well). */
type PartKey = { key: string; part: WholePart };

/** The parts given as one formula instead of a mapping, each as a chip that shows it. */
export function wholePartChips({
  raw,
  keys,
  context,
}: {
  raw: Raw;
  keys: readonly PartKey[];
  context: Context;
}): BlockChip[] {
  return keys.flatMap(({ key, part }): BlockChip[] => {
    const value = raw[key];
    const isEmpty = value === undefined || asList(value).length === 0 || value === "";
    if (isEmpty || isRecord(value)) return [];

    const label = context.texts.labels[WHOLE_LABEL[part]] ?? key;
    return [{ kind: "value", label, text: asLine(value), whole: part }];
  });
}

/** Shown as it is, without its editor. */
export const shownOnly = ({ edit: _edit, ...chip }: BlockChip): BlockChip => chip;

/**
 * The block as it is only shown when a whole part of it is a formula: which fields it has then is
 * known only when it runs. So nothing is asked for, offered or changed, and the formula stays.
 */
export function withWholeParts({
  block,
  ...options
}: {
  block: DisplayBlock;
  raw: Raw;
  keys: readonly PartKey[];
  context: Context;
}): DisplayBlock {
  const whole = wholePartChips(options);
  if (whole.length === 0) return block;

  const set = block.chips.filter((chip) => !chip.isMissing).map(shownOnly);
  return { ...block, chips: [...set, ...whole], defaults: [], addable: [], readOnly: "wholePart" };
}
