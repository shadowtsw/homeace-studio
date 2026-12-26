import type { BlockChip, DisplayBlock, DisplayFlow, FormulaLook } from "@/types/editor";
import {
  readFormula,
  unknownEntityIdsIn,
  type KnownEntities,
} from "@/utils/templates/formulaPatterns";

import { mapQuietChips, quietChipsOf } from "./quietChips";
import { isTemplate } from "./valueEditors";

/** The formula a chip shows: its value when it edits a template, else its text when that is one. */
function formulaOf(chip: BlockChip): string | null {
  // A cut chip holds many values (the data of an event): a formula among them is one of them, and
  // the formula's one line would hide the rest
  if (chip.kind === "entity" || chip.isCut) return null;

  const value = chip.edit?.value;
  if (chip.edit?.editor.type === "template" && typeof value === "string") {
    return isTemplate(value) ? value : null;
  }
  return chip.edit === undefined && isTemplate(chip.text) ? chip.text : null;
}

type LookOptions = {
  /** What HA has; null while the entity list is not loaded (then nothing turns red). */
  known: KnownEntities | null;
  names: Readonly<Record<string, string>>;
  /** Entities whose full name another one has too: a pattern that names one carries its ID. */
  doubleNameIds?: ReadonlySet<string>;
};

/** How the chip of a formula reads. */
export function formulaLookOf({
  text,
  known,
  names,
  doubleNameIds,
}: LookOptions & { text: string }): FormulaLook {
  const hasUnknown = known !== null && unknownEntityIdsIn({ text, known }).length > 0;
  const pattern = readFormula(text);

  if (!pattern) return { kind: "formula", hasUnknown };

  const name = names[pattern.entityId] ?? pattern.entityId;
  const kind = pattern.kind === "value" ? "value" : pattern.state;
  const sameName = doubleNameIds?.has(pattern.entityId) ? { sameNameId: pattern.entityId } : {};
  return { kind, name, hasUnknown, ...sameName };
}

function markChip({ chip, ...options }: LookOptions & { chip: BlockChip }): BlockChip {
  const text = formulaOf(chip);
  return text === null ? chip : { ...chip, formulaLook: formulaLookOf({ text, ...options }) };
}

function markBlock({ block, ...options }: LookOptions & { block: DisplayBlock }): DisplayBlock {
  return {
    ...block,
    chips: block.chips.map((chip) => markChip({ chip, ...options })),
    ...mapQuietChips(block, (chip) => markChip({ chip, ...options })),
    branches: block.branches.map((branch) => ({
      ...branch,
      blocks: branch.blocks.map((inner) => markBlock({ block: inner, ...options })),
    })),
  };
}

function blockHasFormula(block: DisplayBlock): boolean {
  return (
    [...block.chips, ...quietChipsOf(block)].some((chip) => chip.formulaLook !== undefined) ||
    block.branches.some((branch) => branch.blocks.some(blockHasFormula))
  );
}

/** Whether a marked flow shows any formula (then it needs the entity list for its typos). */
export function hasFormula(flow: DisplayFlow): boolean {
  return [...flow.triggers, ...flow.conditions, ...flow.actions].some(blockHasFormula);
}

/**
 * Gives every chip that shows a formula its look (0.17 #7): the two simple patterns read as words,
 * any other formula stays visible as it is. A formula that names an entity HA does not have turns
 * red. Only the text is looked at; HA computes nothing for this (no background request).
 */
export function markFormulaChips({
  flow,
  ...options
}: LookOptions & { flow: DisplayFlow }): DisplayFlow {
  return {
    ...flow,
    triggers: flow.triggers.map((block) => markBlock({ block, ...options })),
    conditions: flow.conditions.map((block) => markBlock({ block, ...options })),
    actions: flow.actions.map((block) => markBlock({ block, ...options })),
  };
}
