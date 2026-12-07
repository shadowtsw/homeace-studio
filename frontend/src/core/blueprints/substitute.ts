// Copied from core/blueprints/substitute.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { BlueprintInput } from "./blueprintFormat";
import { copyTree, hasOwn, isInputRef, isRecord, own, type Raw } from "./tree";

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
 * trip tests.
 *
 * @param own - The automation's keys besides `use_blueprint` (alias, description, id, …).
 */
export function substitute({
  body,
  inputs,
  values,
  own: ownKeys = {},
}: {
  body: Raw;
  inputs: BlueprintInput[];
  values: Raw;
  own?: Raw;
}): SubstituteResult {
  const missing: string[] = [];
  const valueOf = new Map<string, unknown>();
  for (const input of inputs) {
    if (hasOwn(values, input.key)) valueOf.set(input.key, values[input.key]);
    else if (input.hasDefault) valueOf.set(input.key, input.default);
    else missing.push(input.key);
  }
  if (missing.length > 0) return { config: null, missing };

  const replace = (value: unknown): unknown => {
    if (isInputRef(value)) return copyTree(valueOf.get(value["!input"]) ?? null);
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
