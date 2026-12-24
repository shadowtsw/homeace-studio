import type { BlockChip, ChipEdit, ConfigPath, DisplayBlock, WholePart } from "@/types/editor";
import { asList } from "@/utils/list";
import { isRecord } from "@/utils/record";

import { enabledStateOf } from "../enabledState";
import type { Context, Raw } from "./context";
import { keyIn } from "./keyIn";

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

/** The keys HA takes the fields of an action under, also both at once. */
export const DATA_KEYS = ["data", "data_template"];

/** Where an action has its fields: a mapping before a formula, when it has both (Session 110). */
export const dataKeyOf = (raw: Raw): string =>
  DATA_KEYS.find((key) => isRecord(raw[key])) ?? keyIn({ raw, keys: DATA_KEYS });

/** The parts of an action that can be one formula. */
export const ACTION_PARTS: readonly PartKey[] = [
  { key: "target", part: "target" },
  ...DATA_KEYS.map((key) => ({ key, part: "data" as const })),
];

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

type WithWholePartsOptions = {
  block: DisplayBlock;
  raw: Raw;
  keys: readonly PartKey[];
  /** Where the block stands in the config. */
  path: ConfigPath;
  context: Context;
};

/**
 * The block when a whole part of it is a formula: which values that part has is known only when it
 * runs, so none of it is asked for, offered or at HA's default. The other parts stay as they are
 * (owner's order 18.12.: the text of a message to `{{ ziele }}` can be changed). What is left to
 * change decides whether the block is only shown.
 */
export function withWholeParts({ block, path, ...options }: WithWholePartsOptions): DisplayBlock {
  const whole = wholePartChips(options);
  if (whole.length === 0) return block;

  const parts = new Set(whole.map((chip) => chip.whole));
  const locked = options.keys.filter(({ part }) => parts.has(part)).map(({ key }) => key);
  /** HA's own value of a field the formula may hold (the event of a zone): shown, no click puts it there. */
  const isInFormula = ({ edit }: BlockChip): boolean => {
    const key = edit?.path[path.length];
    return locked.some((item) => item === key && !isRecord(options.raw[item]));
  };
  const isTargetOnly = parts.size === 1 && parts.has("target");
  /** A value a click would put into the formula; a field without an editor is never in the target. */
  const isOpen = (edit: ChipEdit | undefined): boolean =>
    edit ? !locked.includes(String(edit.path[path.length])) : isTargetOnly;

  const open = block.chips.filter((chip) => !chip.isMissing || isOpen(chip.edit));
  // A formula for the fields may name the entity as well: offered instead of asked for
  const isInFields = (chip: BlockChip): boolean =>
    parts.has("data") && chip.isMissing === true && chip.edit?.path[path.length] === "target";
  const offered = open.filter(isInFields).flatMap((chip) => (chip.edit ? [chip.edit] : []));

  const shown = {
    ...block,
    chips: [
      ...open
        .filter((chip) => !isInFields(chip))
        .map((chip) => (isInFormula(chip) ? shownOnly(chip) : chip)),
      ...whole,
    ],
    defaults: block.defaults.filter((chip) => isOpen(chip.edit)),
    addable: [...offered, ...block.addable.filter(isOpen)],
  };
  const canChange =
    shown.addable.length > 0 || [...shown.chips, ...shown.defaults].some((chip) => chip.edit);
  return canChange ? shown : { ...shown, readOnly: "wholePart" };
}
