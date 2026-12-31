import { isInputRef, isTemplate, walk } from "@/core/blueprints/import/tree";
import { FIELD_KIND, INPUT_TAG, type FieldKind } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { conditionalOf } from "@/utils/blueprints/conditionalValues";
import { formulaUseOf } from "@/utils/blueprints/formulaUse";
import {
  HELPER_AS,
  helperIdOf,
  helperUseOf,
  helperValue,
  ingredientModes,
} from "@/utils/blueprints/helperValues";
import { textValue, typedValue } from "@/utils/flow/editValue";
import { outageOf } from "@/utils/templates/formulaOutage";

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

/** A time as HA reads one: also "7:00", as people write it in YAML. */
const CLOCK_TIME = /^(\d|[01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
/** A time with the hour in two digits: "07:00". */
const FULL_HOUR = /^\d\d:/;

type IngredientOfRecipe = { recipe: Recipe; ingredient: Ingredient };

/** Only where every place of the ingredient takes a formula. */
export function canBeFormula({ recipe, ingredient }: IngredientOfRecipe): boolean {
  if (!FORMULA_FIELDS.has(ingredient.field)) return false;
  // A formula of the blueprint may read the parts of a duration (`pause.minutes`); a text has none
  if (ingredient.field === FIELD_KIND.duration && ingredient.bridges?.length) return false;

  return ingredientModes(recipe, ingredient.key).formula;
}

/**
 * Whether to say that HA takes no formula there (0.18, review 328): the kind of value could be one, and
 * a place of it refuses. Not where only HomeAce does not offer one, although HA would take it: the
 * parts of a `for`, a duration a formula of the blueprint reads by its parts, a trigger's variable.
 */
export function isFormulaRefused({ recipe, ingredient }: IngredientOfRecipe): boolean {
  if (!FORMULA_FIELDS.has(ingredient.field) || ingredient.bridges?.length) return false;
  if (ingredientModes(recipe, ingredient.key).formula) return false;

  const places: string[] = [];
  walk(recipe.flow, (value, path) => {
    if (isInputRef(value) && value[INPUT_TAG] === ingredient.key) places.push(path);
  });
  return places.length > 0 && !places.some((path) => path.split(".").at(-2) === "for");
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

/**
 * What the formula window starts with: also the formula behind a helper or "Je nachdem", so what it
 * replaces is seen and can be added to (0.18, review 328).
 */
export function formulaToOpen(options: { field: FieldKind; value: unknown }): string | null {
  return isTemplate(options.value) ? options.value : formulaOf(options);
}

/**
 * The formula a blueprint has as its default. It has no look of its own for a helper or "Je nachdem":
 * nothing was chosen yet.
 */
export function defaultFormulaOf({ field, default: value }: Ingredient): string | null {
  if (typeof value !== "string" || !FORMULA_FIELDS.has(field)) return null;

  return isTemplate(value) || isHiddenByField(field, value) ? value : null;
}

/**
 * A time as `<input type="time">` shows it; null for what is none. Only for the field: the value stays
 * as it is written.
 *
 * @example clockTimeOf("7:00") // "07:00"
 */
export function clockTimeOf(text: string): string | null {
  if (!CLOCK_TIME.test(text)) return null;

  return FULL_HOUR.test(text) ? text : `0${text}`;
}

/** Whether the tile's field for this kind would stay empty (or say "off") with that text. */
export function isHiddenByField(field: FieldKind, text: string): boolean {
  if (text.trim() === "") return false;
  if (field === FIELD_KIND.number) return !Number.isFinite(Number(text));
  if (field === FIELD_KIND.time) return clockTimeOf(text) === null;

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
 * Whether the word "unavailable" goes out while the helper or sensor of a text is out: said where it is
 * picked, by the same rule as in the formula window (`outageOf`).
 */
export function sendsWordWithoutHelper({ recipe, ingredient }: IngredientOfRecipe): boolean {
  if (ingredient.field !== FIELD_KIND.text) return false;
  if (helperUseOf({ recipe, ingredient })?.as !== HELPER_AS.formula) return false;

  const use = formulaUseOf({ recipe, ingredient });
  const reading = helperValue({
    field: ingredient.field,
    entityId: "sensor.any",
    as: HELPER_AS.formula,
  });
  return use.isSent === true && outageOf(reading ?? "", use).some(({ kind }) => kind === "word");
}
