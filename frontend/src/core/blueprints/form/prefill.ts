// Copied from core/blueprints/form/prefill.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { buildForm, type FormInput, type FormModel, type HomeFacts } from "./formModel";
import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "../recipe/recipe";
import { deviceFits, entityFits, isMultiple, readThingFilter } from "../import/selectors";
import { hasOwn, type Raw } from "../import/tree";

/**
 * Opening a blueprint with a preset ("Vorlage mit diesem Raum öffnen", ground for pool #23, the
 * assistant "Raum einrichten"): values given by the caller, plus a suggestion for every required
 * thing that exactly one entity or device of the area fits. More than one fits → no suggestion,
 * only the candidates: real blueprints filter loosely (probe8: of 224 required entity inputs, 163
 * only by domain), so a guess between two would often be wrong.
 */
export type Prefill = {
  /** Given values first, then suggestions; never overwrites a given value. */
  values: Raw;
  /** Keys whose value is a suggestion, so the form can mark it. */
  suggested: string[];
  /** What fits per thing input in the area, for the list next to the form. */
  candidates: Record<string, string[]>;
};

/**
 * What fits the ingredients in an area: per thing ingredient the candidates, and a value for each
 * required ingredient that has exactly one candidate and was not given. Values already given stay.
 *
 * @param options.areaId - The area to look in; null looks at the whole home.
 * @param options.given - Values the user already set; never overwritten.
 */

export function prefillForArea({
  ingredients,
  home,
  areaId,
  given = {},
}: {
  ingredients: Ingredient[];
  home: HomeFacts;
  areaId: string | null;
  given?: Raw;
}): Prefill {
  const values: Raw = { ...given };
  const suggested: string[] = [];
  const candidates: Record<string, string[]> = {};

  for (const ingredient of ingredients) {
    const fitting = candidatesFor(ingredient, home, areaId);
    if (fitting === null) continue;
    candidates[ingredient.key] = fitting;

    const isOpen = !hasOwn(given, ingredient.key);
    const [only] = fitting;
    const isRequired = ingredient.role === INGREDIENT_ROLE.required;
    if (isOpen && isRequired && fitting.length === 1 && only !== undefined) {
      values[ingredient.key] = suggestedValue(ingredient, only);
      suggested.push(ingredient.key);
    }
  }
  return { values, suggested, candidates };
}

/** The form's view of a recipe's ingredients. */
export function formInputsOf(ingredients: Ingredient[]): FormInput[] {
  return ingredients.map((ingredient) => ({
    key: ingredient.key,
    selector: ingredient.selector,
    field: ingredient.field,
    isRequired: ingredient.role === INGREDIENT_ROLE.required,
    section: ingredient.section,
    ...(ingredient.role === INGREDIENT_ROLE.optional ? { default: ingredient.default } : {}),
    ...(ingredient.visible !== undefined ? { visible: ingredient.visible } : {}),
  }));
}

/**
 * "Vorlage mit diesem Raum öffnen" as one building block (ground for pool #23): a later assistant
 * calls it per step with the room and what it already knows, and gets the values, which of them are
 * suggestions, and the form those values give (what is still missing, what looks wrong).
 */
export function openWithArea({
  recipe,
  home,
  areaId,
  given,
}: {
  recipe: Recipe;
  home: HomeFacts;
  areaId: string | null;
  given?: Raw;
}): { prefill: Prefill; form: FormModel } {
  const prefill = prefillForArea({ ingredients: recipe.ingredients, home, areaId, given });
  const form = buildForm({
    inputs: formInputsOf(recipe.ingredients),
    sections: recipe.sections,
    values: prefill.values,
    home,
  });
  return { prefill, form };
}

/** The value as the field stores it: a target names the entity, a multiple field takes a list. */
function suggestedValue(ingredient: Ingredient, id: string): unknown {
  if (ingredient.selector.kind === "target") return { entity_id: id };
  return isMultiple(ingredient.selector) ? [id] : id;
}

/** Entity or device IDs of the area that fit; null for inputs that are no entity, device or target. */
function candidatesFor(
  ingredient: Ingredient,
  home: HomeFacts,
  areaId: string | null,
): string[] | null {
  const { kind } = ingredient.selector;
  const filter = readThingFilter(ingredient.selector);
  const inArea = (thingArea: string | null | undefined) => areaId === null || thingArea === areaId;

  if (kind === "entity" || kind === "target") {
    return home.entities
      .filter((entity) => inArea(entity.areaId) && entityFits(entity, filter))
      .map((entity) => entity.entityId);
  }
  if (kind === "device") {
    return home.devices
      .filter((device) => inArea(device.areaId) && deviceFits(device, filter))
      .map((device) => device.id);
  }
  return null;
}
