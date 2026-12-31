import { FIELD_KIND, INPUT_TAG, type FieldKind } from "@/core/blueprints/import/blueprintFormat";
import { ENTITY_ID, ENTITY_ID_PATTERN_SOURCE } from "@/core/entityId";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { isInputRef, walk } from "@/core/blueprints/import/tree";
import { valueModesAt, type ValueModes } from "@/core/blueprints/form/valueModes";

/**
 * A helper in place of a fixed value (0.17, rest point 5; dummy `HELPS`): the list column offers
 * helpers of the kind the value is, where the places of the ingredient take one. A place that takes
 * a helper's entity ID gets the ID (numeric_state `above`, a time trigger's `at`); a place that takes
 * a formula gets one that reads the helper. Where neither works, only a fixed value goes.
 */

/** Which helpers fit which kind of value. Durations wait for a probe of the unit (seconds?). */
export const HELPER_DOMAINS: Partial<Record<FieldKind, readonly string[]>> = {
  [FIELD_KIND.number]: ["input_number", "number", "sensor"],
  [FIELD_KIND.boolean]: ["input_boolean", "binary_sensor"],
  [FIELD_KIND.time]: ["input_datetime"],
  [FIELD_KIND.text]: ["input_text"],
};

/** How the helper goes in: its entity ID as it is, or a formula reading it. */
export const HELPER_AS = { entity: "entity", formula: "formula" } as const;
export type HelperAs = (typeof HELPER_AS)[keyof typeof HELPER_AS];

/**
 * What the formula of a text reads besides text helpers (Fund 202): any state is a text. In place of
 * an entity ID it stays with text helpers.
 */
const TEXT_FORMULA_DOMAINS: readonly string[] = [
  "input_text",
  "text",
  "input_select",
  "select",
  "input_number",
  "number",
  "counter",
  "input_datetime",
  "sensor",
];

function domainsOf(field: FieldKind, as: HelperAs): readonly string[] {
  const isTextFormula = field === FIELD_KIND.text && as === HELPER_AS.formula;
  return isTextFormula ? TEXT_FORMULA_DOMAINS : (HELPER_DOMAINS[field] ?? []);
}

export type HelperUse = { domains: readonly string[]; as: HelperAs };

/**
 * A formula `helperValue` writes: the helper's ID is the first quoted text. Only plain entity IDs go
 * in, nothing that could close the quotes.
 */
const HELPER_FORMULA = new RegExp(`^\\{\\{ (?:states|is_state)\\('(${ENTITY_ID_PATTERN_SOURCE})'`);
/**
 * How the number of a helper was written before 0.18, with 0 for a helper that gives no number. Such a
 * value stays as it is stored; new ones name no value of their own (owner, Fund 95).
 */
const NUMBER_WITH_ZERO = / \| float\(0\) \}\}$/;
const ONLY_FIXED: ValueModes = { fixed: true, helperEntity: false, formula: false };
const FORMULA: ValueModes = { fixed: true, helperEntity: false, formula: true };

/**
 * What every place of the ingredient takes: a kind of value only when all of them take it. The
 * variable bridge renders a formula; a trigger variable takes fixed values only.
 *
 * @example ingredientModes(recipe, "lux_limit") // { fixed: true, helperEntity: true, formula: false }
 */
export function ingredientModes(recipe: Recipe, key: string): ValueModes {
  const all: ValueModes[] = [];
  walk(recipe.flow, (value, path) => {
    if (isInputRef(value) && value[INPUT_TAG] === key) all.push(valueModesAt(recipe.flow, path));
  });
  const ingredient = recipe.ingredients.find((item) => item.key === key);
  for (const bridge of ingredient?.bridges ?? []) {
    all.push(bridge.isTriggerVariable ? ONLY_FIXED : FORMULA);
  }
  if (all.length === 0) return ONLY_FIXED;
  return {
    fixed: true,
    helperEntity: all.every((modes) => modes.helperEntity),
    formula: all.every((modes) => modes.formula),
  };
}

/** Which helpers the ingredient can take and how; null when only a fixed value goes. */
export function helperUseOf({
  recipe,
  ingredient,
}: {
  recipe: Recipe;
  ingredient: Ingredient;
}): HelperUse | null {
  const { field } = ingredient;
  if (!HELPER_DOMAINS[field]) return null;
  const modes = ingredientModes(recipe, ingredient.key);
  // On or off is never an entity ID in place of the value: a state condition would compare names
  if (modes.helperEntity && ingredient.field !== FIELD_KIND.boolean) {
    return { domains: domainsOf(field, HELPER_AS.entity), as: HELPER_AS.entity };
  }
  if (!modes.formula) return null;
  return { domains: domainsOf(field, HELPER_AS.formula), as: HELPER_AS.formula };
}

/**
 * The value that reads the helper; null for an ID that is not a plain entity ID of a fitting kind.
 *
 * @example helperValue({ field: "number", entityId: "input_number.x", as: "formula" })
 *   // "{{ states('input_number.x') | float }}"
 */
export function helperValue({
  field,
  entityId,
  as,
}: {
  field: FieldKind;
  entityId: string;
  as: HelperAs;
}): string | null {
  const domain = ENTITY_ID.test(entityId) ? entityId.split(".")[0] : undefined;
  if (!domain || !domainsOf(field, as).includes(domain)) return null;
  if (as === HELPER_AS.entity) return entityId;
  if (field === FIELD_KIND.number) return `{{ states('${entityId}') | float }}`;
  if (field === FIELD_KIND.boolean) return `{{ is_state('${entityId}', 'on') }}`;
  return `{{ states('${entityId}') }}`;
}

/** The helper a value reads, when it is one `helperValue` writes or wrote; else null. */
export function helperIdOf({ field, value }: { field: FieldKind; value: unknown }): string | null {
  if (typeof value !== "string") return null;
  const entityId =
    ENTITY_ID.test(value) && field !== FIELD_KIND.boolean
      ? value
      : (HELPER_FORMULA.exec(value)?.[1] ?? null);
  if (!entityId) return null;
  const written =
    field === FIELD_KIND.number ? value.replace(NUMBER_WITH_ZERO, " | float }}") : value;
  const isOurs = [HELPER_AS.entity, HELPER_AS.formula].some(
    (as) => helperValue({ field, entityId, as }) === written,
  );
  return isOurs ? entityId : null;
}
