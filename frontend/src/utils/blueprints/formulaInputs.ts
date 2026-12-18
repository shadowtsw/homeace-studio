import { variablesIn } from "@/core/blueprints/import/formulas";
import { isTemplate } from "@/core/blueprints/import/tree";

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
