import { isTemplate, isRecord, own, walk, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";

/**
 * What HA refuses in `trigger_variables` (`limited_ok=False` in helpers/template, read on
 * 2026.12.3): they are computed while the automation is set up, before anything of the home counts.
 */
const NOT_THERE = [
  "area_id|area_name|closest|device_attr|device_id|distance|expand|has_value|is_device_attr",
  "is_hidden_entity|is_state|is_state_attr|now|relative_time|state_attr|state_attr_translated",
  "state_translated|states|time_since|time_until|today_at|utcnow",
].join("|");

const FORMULA_PART = /\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g;
/** Called, used as a filter or a test, or `states.light.x`; a variable of that name is none. */
const USES = [
  new RegExp(`(?<![.\\w])(${NOT_THERE})\\s*\\(`),
  new RegExp(`\\|\\s*(${NOT_THERE})\\b`),
  new RegExp(`\\bis\\s+(?:not\\s+)?(${NOT_THERE})\\b`),
  /(?<![.\w])(states)\s*[.[]/,
];

/**
 * An automation gives an ingredient a formula ("states('input_number.x')"), and a trigger reads that
 * ingredient: HA loads it, fails to set up the triggers and only says so in its log; the automation
 * never starts (0.17.2, Fund 77). `validate_config` does not notice. Answers what HA writes there;
 * null when the triggers can be set up.
 */
export function triggerVariableRefusal(recipe: Recipe, config: Raw): string | null {
  const variables = own(config, "trigger_variables");
  if (!isRecord(variables)) return null;

  for (const { bridges = [] } of recipe.ingredients) {
    for (const { variable, isTriggerVariable } of bridges) {
      const name = isTriggerVariable ? unknownIn(own(variables, variable)) : null;
      if (name) return `trigger_variables: Use of '${name}' is not supported in limited templates`;
    }
  }
  return null;
}

/** The first function in a value that HA does not know there. */
function unknownIn(tree: unknown): string | null {
  let found: string | null = null;
  walk(tree, (value) => {
    if (found || !isTemplate(value)) return;
    const code = (value.match(FORMULA_PART) ?? []).join(" ").replace(STRING_LITERAL, "''");
    found = USES.map((use) => use.exec(code)?.[1]).find((name) => name !== undefined) ?? null;
  });
  return found;
}
