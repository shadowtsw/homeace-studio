import { isInputRef, isTemplate, walk } from "@/core/blueprints/import/tree";
import { FIELD_KIND, INPUT_TAG, type FieldKind } from "@/core/blueprints/import/blueprintFormat";
import { isInCheck } from "@/core/blueprints/form/valueModes";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { ChipEdit } from "@/types/editor";
import { conditionalOf } from "@/utils/blueprints/conditionalValues";
import {
  HELPER_AS,
  helperIdOf,
  helperUseOf,
  ingredientModes,
} from "@/utils/blueprints/helperValues";
import { textValue, typedValue } from "@/utils/flow/editValue";

/**
 * A formula in place of a fixed value while filling in a blueprint (0.18, Fund 161): the row
 * "Formel …" of the list column, the button in the tile and the formula window behind both. Where one
 * goes in is the rule of `core/blueprints/form/valueModes.ts`, as for a helper and "Je nachdem".
 */
const FORMULA_FIELDS: ReadonlySet<FieldKind> = new Set([
  FIELD_KIND.number,
  FIELD_KIND.boolean,
  FIELD_KIND.time,
  FIELD_KIND.duration,
  FIELD_KIND.text,
]);

/** What `<input type="time">` can show. */
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

type IngredientOfRecipe = { recipe: Recipe; ingredient: Ingredient };

/** Only where every place of the ingredient takes a formula. */
export function canBeFormula({ recipe, ingredient }: IngredientOfRecipe): boolean {
  if (!FORMULA_FIELDS.has(ingredient.field)) return false;
  // A formula of the blueprint may read the parts of a duration (`pause.minutes`); a text has none
  if (ingredient.field === FIELD_KIND.duration && ingredient.bridges?.length) return false;

  return ingredientModes(recipe, ingredient.key).formula;
}

/**
 * The formula a value is, as it is written; null for a fixed value and for what has a look of its own
 * (a helper, "Je nachdem"). Text its field cannot show ("abc" for a number) counts too: an empty
 * field would hide it.
 *
 * @example formulaOf({ field: "number", value: "{{ states('sensor.t') | float + 2 }}" }) // the text
 * @example formulaOf({ field: "number", value: "{{ states('sensor.t') | float }}" }) // null: a helper
 */
export function formulaOf({ field, value }: { field: FieldKind; value: unknown }): string | null {
  if (typeof value !== "string" || !FORMULA_FIELDS.has(field)) return null;
  if (!isTemplate(value) && !isHiddenByField(field, value)) return null;

  return helperIdOf({ field, value }) || conditionalOf(value) ? null : value;
}

/** Whether the tile's field for this kind would stay empty (or say "off") with that text. */
export function isHiddenByField(field: FieldKind, text: string): boolean {
  if (text.trim() === "") return false;
  if (field === FIELD_KIND.number) return !Number.isFinite(Number(text));
  if (field === FIELD_KIND.time) return !CLOCK_TIME.test(text);

  return field === FIELD_KIND.boolean;
}

/**
 * What was typed in the formula window as the value of the field: a plain number or yes/no typed in
 * place of a formula is one (HA takes no text for it), everything else goes out as typed.
 */
export function typedFormulaValue({ field, text }: { field: FieldKind; text: string }): unknown {
  if (field === FIELD_KIND.number) return typedValue({ input: text, original: 0 });
  if (field === FIELD_KIND.boolean) return typedValue({ input: text, original: false });

  return textValue(text);
}

/**
 * Whether the run ends while the helper of a number is out: its formula has no default, so HA has no
 * number to send. Not where a trigger or a condition reads the helper: no run is on its way there.
 */
export function endsRunWithoutHelper({ recipe, ingredient }: IngredientOfRecipe): boolean {
  if (ingredient.field !== FIELD_KIND.number) return false;
  if (helperUseOf({ recipe, ingredient })?.as !== HELPER_AS.formula) return false;

  return formulaUseOf({ recipe, ingredient }).isSent === true;
}

/**
 * What the formula window has to know about the ingredient's places to say what an entity that is
 * out does. Nothing for triggers and conditions; a formula the blueprint reads as a variable is worked
 * out before the first step (measured on HA 2025.8.0 and 2026.12.3: the run does not even start).
 */
export function formulaUseOf({
  recipe,
  ingredient,
}: IngredientOfRecipe): Pick<
  ChipEdit,
  "isSent" | "isNumberOnly" | "isWordRefused" | "isBeforeRun"
> {
  const { field, bridges = [] } = ingredient;
  let isSent = bridges.length > 0;
  walk(recipe.flow, (value, path) => {
    const isHere = isInputRef(value) && value[INPUT_TAG] === ingredient.key;
    if (isHere && !isInCheck(recipe.flow, path)) isSent = true;
  });

  return {
    isSent,
    isNumberOnly: field === FIELD_KIND.number || field === FIELD_KIND.duration,
    isWordRefused: field !== FIELD_KIND.text,
    isBeforeRun: bridges.length > 0,
  };
}
