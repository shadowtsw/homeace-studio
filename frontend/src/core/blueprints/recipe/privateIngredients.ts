// Copied from core/blueprints/recipe/privateIngredients.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isInputRef, isRecord, isTemplate, join, own, walk } from "../import/tree";
import { FIELD_KIND, INPUT_TAG } from "../import/blueprintFormat";
import { PRIVATE_IN, PRIVATE_KIND, type PrivateWhere } from "./privateBit";
import type { Finding } from "./privateText";
import { findingsInTree, isActionPlace } from "./privateValues";
import type { Ingredient, Recipe } from "./recipe";
import { SECRET_LOOK, secretLookOf } from "./secretName";

/**
 * What an ingredient brings along that is personal (0.18, Fund 178): its default and the options of a
 * selection, judged like a fixed value at every place the ingredient stands in the flow, and by the
 * ingredient's own key and name.
 */

/** Where a value would stand, and the value as it would be there. */
type Place = { path: string; value: unknown };
type Add = (found: Finding, where: PrivateWhere) => void;
type OfRecipe = { recipe: Recipe; ingredient: Ingredient };

const PASSWORD_PLACE = "password";
const PIN_PLACE = "pin";
const OWN_SCRIPT = "script.";
/** What a formula puts out, "{{ … }}". */
const OUTPUT = /\{\{[^{}]*\}\}/g;

export function findInIngredient({ add, ...options }: OfRecipe & { add: Add }): void {
  const { ingredient } = options;
  const { key, default: value } = ingredient;
  if (value !== undefined) {
    findAtPlaces({
      ...options,
      value,
      add: (found, path) => add(found, { in: PRIVATE_IN.default, ingredient: key, path }),
    });
  }
  for (const option of optionTexts(ingredient)) {
    findAtPlaces({
      ...options,
      value: option,
      add: (found) => add(found, { in: PRIVATE_IN.option, ingredient: key }),
    });
  }
}

function findAtPlaces({
  value,
  add,
  ...options
}: OfRecipe & { value: unknown; add: (found: Finding, path: string) => void }): void {
  const places = flowPlaces({ ...options, value });
  // The name of an action is no thing ("tts.cloud_say"), but a script of the home is one
  const isActionName =
    places.length > 0 &&
    places.every(({ path }) => isActionPlace(path)) &&
    !String(value).startsWith(OWN_SCRIPT);
  for (const path of isActionName ? [] : ownPlaces(options)) {
    findingsInTree({ tree: value, base: path, add });
  }
  for (const place of places) {
    if (place.value === value) {
      findingsInTree({ tree: value, base: place.path, add });
      continue;
    }
    // Filled into a longer text: only what comes from the value, the rest is found in the flow
    findingsInTree({
      tree: place.value,
      base: place.path,
      add: (found) => {
        const text = String(value);
        if (text.includes(found.value)) add(found, "");
        // "Bearer {{ token }}" under a key of a secret is one as a whole: the value is what matters
        else if (found.kind === PRIVATE_KIND.secret && text !== "" && found.value.includes(text))
          add({ ...found, value: text }, "");
      },
    });
  }
}

/** The value on its own, under the ingredient's key, and as the secret its name or field says. */
function ownPlaces({ ingredient }: OfRecipe): string[] {
  const { field, key, name, selector } = ingredient;
  // A selection has names of its own to choose from: "auth_mode: basic" is no key
  const isNamedByKey = field !== FIELD_KIND.select;
  const isPassword = own(selector.options, "type") === PASSWORD_PLACE;

  return [
    "",
    ...(isNamedByKey ? [key, ...namedPlace(name)] : []),
    ...(isPassword ? [PASSWORD_PLACE] : []),
  ];
}

/** A Russian name leaves no trace in the key ("Пароль" → "input"), so the name counts as well. */
function namedPlace(name: string): string[] {
  const look = secretLookOf(name);
  if (!look) return [];

  return [look === SECRET_LOOK.digits ? PIN_PLACE : PASSWORD_PLACE];
}

/**
 * Every place of the flow the value reaches: as `!input`, under the name formulas read it by, and in
 * the texts that put it out ("Bearer {{ token }}").
 */
function flowPlaces({ recipe, ingredient, value }: OfRecipe & { value: unknown }): Place[] {
  const variables = (ingredient.bridges ?? []).map(({ variable }) => variable);
  const places: Place[] = variables.map((name) => ({ path: join("variables", name), value }));
  walk(recipe.flow, (item, path) => {
    if (isInputRef(item) && item[INPUT_TAG] === ingredient.key) places.push({ path, value });
    if (!isTemplate(item) || (typeof value !== "string" && typeof value !== "number")) return;
    const filled = filledIn({ template: item, variables, value: String(value) });
    if (filled !== null) places.push({ path, value: filled });
  });

  return places;
}

/**
 * A text with the value in it, other formulas left empty; null where it is not put out as it is.
 *
 * @example filledIn({ template: "Bearer {{ key }}", variables: ["key"], value: "abc" }) // "Bearer abc"
 */
function filledIn({
  template,
  variables,
  value,
}: {
  template: string;
  variables: readonly string[];
  value: string;
}): string | null {
  let isUsed = false;
  const text = template.replace(OUTPUT, (output) => {
    const name = output.slice(2, -2).replace(/^-|-$/g, "").split("|")[0]?.trim() ?? "";
    if (!variables.includes(name)) return "";
    isUsed = true;
    return value;
  });

  return isUsed && !isTemplate(text) ? text : null;
}

/** The values and labels of a selection's options, each once. */
function optionTexts({ field, selector }: Ingredient): string[] {
  const options = own(selector.options, "options");
  if (field !== FIELD_KIND.select || !Array.isArray(options)) return [];
  const texts = options.flatMap((option: unknown) =>
    isRecord(option) ? [own(option, "value"), own(option, "label")] : [option],
  );

  return [...new Set(texts.filter((text) => typeof text === "string"))];
}
