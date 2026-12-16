// Copied from core/blueprints/import/coverage.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { FIELD_KIND, type BlueprintModel } from "./blueprintFormat";

/**
 * How far HomeAce's form covers real blueprints: an input is covered when its selector gets a field
 * of its own (not the YAML fallback). Measured on the touchstone and the community selection with
 * `Werkzeuge/blueprint-probe` (see docs/features/blueprints.md).
 */
export type Coverage = {
  blueprints: number;
  /** Blueprints where every input has its own field. */
  fullyCovered: number;
  inputs: number;
  covered: number;
  /** Per selector kind ("" = none): inputs and whether HomeAce has a field. */
  bySelector: Record<string, { inputs: number; isCovered: boolean }>;
};

/** Counts the inputs of these blueprints and how many of them get a field of their own. */

export function measureCoverage(blueprints: BlueprintModel[]): Coverage {
  const bySelector: Coverage["bySelector"] = {};
  let inputs = 0;
  let covered = 0;
  let fullyCovered = 0;

  for (const blueprint of blueprints) {
    let isFull = true;
    for (const input of blueprint.inputs) {
      const isCovered = input.field !== FIELD_KIND.yaml;
      const row = bySelector[input.selector.kind] ?? { inputs: 0, isCovered };
      row.inputs += 1;
      bySelector[input.selector.kind] = row;
      inputs += 1;
      if (isCovered) covered += 1;
      else isFull = false;
    }
    if (isFull) fullyCovered += 1;
  }
  return { blueprints: blueprints.length, fullyCovered, inputs, covered, bySelector };
}
