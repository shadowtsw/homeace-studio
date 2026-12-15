// Copied from core/blueprints/form/substitute.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG, type BlueprintInput, type BlueprintSection } from "../import/blueprintFormat";
import { copyTree, hasOwn, isInputRef, isRecord, own, type Raw } from "../import/tree";
import { hiddenInputs, visibilityInputs } from "../import/visibility";

export type SubstituteResult = {
  /** The automation or script as HA would run it; null when an input is missing. */
  config: Raw | null;
  /** Required inputs without a value (HA refuses with "Missing input"). */
  missing: string[];
};

/**
 * What HA makes of a blueprint automation: every `!input` replaced by its value or default, then
 * the automation's own keys on top (alias, description, and, as probe9 showed, own triggers,
 * conditions, actions or mode replace those of the blueprint). Like HA's `blueprint/substitute`,
 * without HA: for the dry run of a blueprint automation, the preview while filling in, and the round
 * trip tests. An input hidden by `visible` runs with its default, or null without one, whatever
 * value it has, and is never missing (HA's `inputs_with_default`, 2026.11).
 *
 * @param own - The automation's keys besides `use_blueprint` (alias, description, id, …).
 */
export function substitute({
  body,
  inputs,
  sections = [],
  values,
  own: ownKeys = {},
}: {
  body: Raw;
  inputs: BlueprintInput[];
  /** For a section's `visible`. */
  sections?: BlueprintSection[];
  values: Raw;
  own?: Raw;
}): SubstituteResult {
  const missing: string[] = [];
  const valueOf = new Map<string, unknown>();
  const hidden = hiddenInputs({ inputs: visibilityInputs({ inputs, sections }), values });
  for (const input of inputs) {
    if (hidden.has(input.key)) valueOf.set(input.key, input.hasDefault ? input.default : null);
    else if (hasOwn(values, input.key)) valueOf.set(input.key, values[input.key]);
    else if (input.hasDefault) valueOf.set(input.key, input.default);
    else missing.push(input.key);
  }
  if (missing.length > 0) return { config: null, missing };

  const replace = (value: unknown): unknown => {
    if (isInputRef(value)) return copyTree(valueOf.get(value[INPUT_TAG]) ?? null);
    if (Array.isArray(value)) return value.map(replace);
    if (isRecord(value)) {
      const copy: Raw = {};
      for (const key of Object.keys(value)) copy[key] = replace(value[key]);
      return copy;
    }
    return value;
  };

  const filled = replace(body) as Raw;
  for (const key of Object.keys(ownKeys)) {
    if (key !== "use_blueprint") filled[key] = copyTree(own(ownKeys, key));
  }
  return { config: filled, missing: [] };
}
