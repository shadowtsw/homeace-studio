import { variablesIn } from "@/core/blueprints/import/formulas";
import { isTemplate } from "@/core/blueprints/import/tree";
import type { BlockChip } from "@/types/editor";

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

/** The same by name, for the formula window (`ChipEdit.variables`). */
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
 * its window which variables it may read. The bridge behind a variable stays with the ingredient
 * (`Ingredient.bridges`), so the text can be changed like any other formula.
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
  if (chip.edit?.editor.type !== "template" || byVariable.size === 0) return shown;

  const variables = new Map([...byVariable].map(([name, key]) => [name, names[key] ?? key]));
  return { ...shown, edit: { ...chip.edit, variables } };
}
