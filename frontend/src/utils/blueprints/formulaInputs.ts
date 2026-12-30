import { variablesIn } from "@/core/blueprints/import/formulas";
import { isTemplate } from "@/core/blueprints/import/tree";
import type { BlockChip, ChipEdit } from "@/types/editor";

/** Where a formula is computed before `variables` exist (core `triggerBridges.ts`, EARLY_KEYS). */
const EARLY_KEYS = new Set<unknown>(["triggers", "trigger", "trigger_variables"]);

/** Whether the window of this value can show a formula: now, or after the switch (0.18). */
function takesFormula({ editor, variants }: ChipEdit): boolean {
  return (
    editor.type === "template" || Boolean(variants?.some((one) => one.editor.type === "template"))
  );
}

/** The ingredients a formula reads through their variables, in order. */
export function formulaInputs({
  text,
  byVariable,
}: {
  text: string;
  byVariable: ReadonlyMap<string, string>;
}): string[] {
  if (!isTemplate(text)) return [];
  const keys = variablesIn(text)
    .map((name) => byVariable.get(name))
    .filter((key): key is string => key !== undefined);
  return [...new Set(keys)];
}

/** The same by name, for the formula window (`ChipEdit.variables.names`). */
export function ingredientsRead({
  text,
  variables,
}: {
  text: string;
  variables: ReadonlyMap<string, string>;
}): string[] {
  return formulaInputs({ text, byVariable: variables });
}

/**
 * A chip of a blueprint's flow that shows a formula: which ingredients it reads (`formula`), and for
 * its window which variables it may read and whether a trigger reads them (`isEarly`). The bridge
 * behind a variable stays with the ingredient (`Ingredient.bridges`), so the text can be changed
 * like any other formula.
 */
export function formulaChip({
  chip,
  byVariable,
  names,
}: {
  chip: BlockChip;
  byVariable: ReadonlyMap<string, string>;
  names: Readonly<Record<string, string>>;
}): BlockChip {
  const formula = formulaInputs({ text: chip.text, byVariable });
  const shown = formula.length > 0 ? { ...chip, formula } : chip;
  // Also without variables: the window knows it is a blueprint's formula (Fund 95)
  if (!chip.edit || !takesFormula(chip.edit)) return shown;

  const named = new Map([...byVariable].map(([name, key]) => [name, names[key] ?? key]));
  const variables = { names: named, isEarly: EARLY_KEYS.has(chip.edit.path[0]) };
  return { ...shown, edit: { ...chip.edit, variables } };
}
