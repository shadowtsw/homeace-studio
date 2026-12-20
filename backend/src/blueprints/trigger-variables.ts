import { isTemplate, isRecord, own, walk, type Raw } from "../core/blueprints/import/tree";
import { fillRecipe, type Recipe } from "../core/blueprints/recipe/recipe";

/**
 * What HA refuses in `trigger_variables` (`limited_ok=False` in helpers/template, read on
 * 2026.12.3): they are computed while the automation is set up, before anything of the home counts.
 */
const NOT_THERE = [
  "area_id|area_name|closest|device_attr|device_id|distance|expand|floor_id|floor_name|has_value",
  "is_device_attr|is_hidden_entity|is_state|is_state_attr|label_id|label_name|now|relative_time",
  "state_attr|state_attr_translated|state_translated|states|time_since|time_until|today_at|utcnow",
].join("|");

const COMMENT = /\{#[\s\S]*?#\}/g;
const FORMULA_PART = /\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g;
/** Called, used as a filter or a test, or `states.light.x`; a variable of that name is none. */
const USES = [
  new RegExp(`(?<![.\\w])(${NOT_THERE})\\s*\\(`),
  new RegExp(`\\|\\s*(${NOT_THERE})\\b`),
  new RegExp(`\\bis\\s+(?:not\\s+)?(${NOT_THERE})\\b`),
  /(?<![.\w])(states)\s*[.[]/,
];

/** An ingredient that needs a fixed value: its name, and what HA writes into its log. */
export type FixedOnly = { name: string; reason: string };

/**
 * An automation gives an ingredient a formula ("states('input_number.x')"), and a trigger reads that
 * ingredient: HA loads it, fails to set up the triggers and only says so in its log; the automation
 * never starts (0.17.2, Fund 77). Neither saving nor `validate_config` notices. Null when the
 * triggers can be set up. `config`: the filled-in flow.
 */
export function fixedOnlyIn(recipe: Recipe, config: Raw): FixedOnly | null {
  const variables = own(config, "trigger_variables");
  if (!isRecord(variables)) return null;

  for (const { name, bridges = [] } of recipe.ingredients) {
    for (const { variable, isTriggerVariable } of bridges) {
      const use = isTriggerVariable ? unknownIn(own(variables, variable)) : null;
      if (use) return { name, reason: `Use of '${use}' is not supported in limited templates` };
    }
  }
  return null;
}

/** The same for values that are not filled in yet; null while a required one is missing. */
export function fixedOnlyOf(recipe: Recipe, values: Raw): FixedOnly | null {
  const { config } = fillRecipe({ recipe, values });
  return config ? fixedOnlyIn(recipe, config) : null;
}

/** As a reason in a sentence, next to those of HA. */
export const reasonOf = (found: FixedOnly | null): string | null =>
  found && `${found.name}: ${found.reason}`;

/** The first function in a value that HA does not know there. */
function unknownIn(tree: unknown): string | null {
  let found: string | null = null;
  walk(tree, (value) => {
    if (found || !isTemplate(value)) return;
    const parts = value.replace(COMMENT, "").match(FORMULA_PART) ?? [];
    const code = parts.join(" ").replace(STRING_LITERAL, "''");
    found = USES.map((use) => use.exec(code)?.[1]).find((name) => name !== undefined) ?? null;
  });
  return found;
}
