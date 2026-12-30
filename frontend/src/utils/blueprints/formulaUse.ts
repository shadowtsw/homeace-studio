import { INPUT_TAG, FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { isInputRef, isRecord, own, valueAt, walk } from "@/core/blueprints/import/tree";
import { isInCheck } from "@/core/blueprints/form/valueModes";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { ChipEdit } from "@/types/editor";
import { SCRIPT_CALL_PREFIX } from "@/utils/flow/toDisplayFlow/formulaWay";

/**
 * What the formula window has to know about the places of an ingredient while a blueprint is filled in
 * (0.18, Fund 161): what an entity that is out does there, and which names only a run knows.
 */

type IngredientOfRecipe = { recipe: Recipe; ingredient: Ingredient };

type UseOfPlaces = Pick<
  ChipEdit,
  "isSent" | "isNumberOnly" | "isWordRefused" | "isTakenAsIs" | "isBeforeRun" | "runNames"
>;

/** Data of an event: what goes wrong there ends no run, HA sends the event without its data. */
const EVENT_DATA = new Set(["event_data", "event_data_template"]);
const SERVICE_DATA = new Set(["data", "data_template"]);
/** Mappings inside the data of an action HA passes on unread: of a notification, of a script. */
const PASSED_ON = new Set(["data", "variables"]);
/** What HA itself gives a run. */
const NAMES_OF_A_RUN = ["trigger", "this", "context", "repeat", "wait"];

/** What HA does with the value of a place: check it for the action, or hand it on as it is. */
type PlaceKind = "checked" | "asItIs" | "event";

/**
 * Nothing for triggers and conditions; a formula the blueprint reads as a variable is worked out before
 * the first step, and what the blueprint does with its result is not known here (measured on HA
 * 2025.8.0 and 2026.12.3).
 */
export function formulaUseOf({ recipe, ingredient }: IngredientOfRecipe): UseOfPlaces {
  const { field, bridges = [] } = ingredient;
  const places: PlaceKind[] = [];
  let isBeforeRun = bridges.length > 0;
  let isChecked = false;
  walk(recipe.flow, (value, path) => {
    if (!isInputRef(value) || value[INPUT_TAG] !== ingredient.key) return;
    if (path.startsWith("variables.")) isBeforeRun = true;
    else if (isInCheck(recipe.flow, path)) isChecked = true;
    else places.push(placeKind(recipe, path));
  });

  const sent = places.filter((kind) => kind !== "event");
  const isTakenAsIs =
    !isBeforeRun && !isChecked && sent.length > 0 && sent.every((kind) => kind === "asItIs");
  const isNumeric = field === FIELD_KIND.number || field === FIELD_KIND.duration;

  return {
    isSent: isBeforeRun || sent.length > 0,
    isNumberOnly: isNumeric && !isTakenAsIs,
    isWordRefused: field !== FIELD_KIND.text && !isTakenAsIs,
    isTakenAsIs,
    isBeforeRun,
    runNames: runNamesOf(recipe),
  };
}

function placeKind(recipe: Recipe, path: string): PlaceKind {
  const parts = path.split(".");
  if (parts.some((part) => EVENT_DATA.has(part))) return "event";

  const at = parts.findIndex((part) => SERVICE_DATA.has(part));
  if (at === -1) return parts.includes("variables") ? "asItIs" : "checked";

  const step = valueAt(recipe.flow, parts.slice(0, at).join("."));
  const action = isRecord(step) ? (own(step, "action") ?? own(step, "service")) : undefined;
  const isScript = typeof action === "string" && action.startsWith(SCRIPT_CALL_PREFIX);

  return isScript || PASSED_ON.has(parts[at + 1] ?? "") ? "asItIs" : "checked";
}

/**
 * The names only a run knows, each with what to call it: an ingredient by its own name where the
 * blueprint reads it through a variable, else the variable. HA has no value for them in the window.
 */
function runNamesOf(recipe: Recipe): ReadonlyMap<string, string> {
  const names = new Map(NAMES_OF_A_RUN.map((name) => [name, name]));
  const addKeys = (value: unknown): void => {
    if (isRecord(value)) for (const key of Object.keys(value)) names.set(key, key);
  };

  addKeys(own(recipe.flow, "fields"));
  addKeys(own(recipe.flow, "trigger_variables"));
  walk(recipe.flow, (value) => {
    if (!isRecord(value)) return;
    addKeys(own(value, "variables"));
    const answer = own(value, "response_variable");
    if (typeof answer === "string") names.set(answer, answer);
  });
  for (const { name, bridges = [] } of recipe.ingredients) {
    for (const { variable } of bridges) names.set(variable, name);
  }

  return names;
}
