// Copied from core/blueprints/ownEdit.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { FIELD_KIND, INPUT_TAG, type Selector } from "./blueprintFormat";
import { variablesIn } from "./formulas";
import {
  fixIngredient,
  INGREDIENT_ROLE,
  keyFromName,
  makeIngredient,
  type Ingredient,
  type IngredientRole,
  type Recipe,
  type RecipeChange,
} from "./recipe";
import { THING_SELECTORS } from "./selectors";
import { copyTree, isInputRef, isTemplate, valueAt, walk } from "./tree";

/**
 * Editing an own blueprint (0.17 scenes B, E, E2): where each place gets its value ("Fest",
 * "Optional", "Pflicht"), names and defaults of ingredients, and ingredients that go when their
 * last place goes. Every function answers a new recipe; the one given stays as it was.
 */

/** Where a place gets its value: written into the flow, or an ingredient (with or without default). */
export const PLACE_MODE = {
  fixed: "fixed",
  optional: "optional",
  required: "required",
} as const;
export type PlaceMode = (typeof PLACE_MODE)[keyof typeof PLACE_MODE];

/** Why an ingredient cannot become fixed; each is said in its own words. */
export const FIX_LOCK = {
  /** Things (devices, entities, areas …) differ in every home. */
  thing: "thing",
  /** A place for own steps stays open. */
  slot: "slot",
  /** A formula reads it: it stays an ingredient. */
  formula: "formula",
} as const;
export type FixLock = (typeof FIX_LOCK)[keyof typeof FIX_LOCK];

/** Why the ingredient may not become fixed, or null when it may. */
export function fixLockOf(ingredient: Ingredient): FixLock | null {
  if (ingredient.field === FIELD_KIND.slot) return FIX_LOCK.slot;
  if (THING_SELECTORS.has(ingredient.selector.kind)) return FIX_LOCK.thing;
  if ((ingredient.bridges ?? []).length > 0) return FIX_LOCK.formula;
  return null;
}

export function modeOf(ingredient: Ingredient): PlaceMode {
  return ingredient.role === INGREDIENT_ROLE.required ? PLACE_MODE.required : PLACE_MODE.optional;
}

/** The paths of the flow that hold `!input key`, top to bottom. */
export function placesOf(recipe: Recipe, key: string): string[] {
  const paths: string[] = [];
  walk(recipe.flow, (value, path) => {
    if (isRef(value, key)) {
      paths.push(path);
      return false;
    }
    return undefined;
  });
  return paths;
}

function isRef(value: unknown, key: string): boolean {
  return isInputRef(value) && value[INPUT_TAG] === key;
}

/**
 * The ingredients the flow still uses: each `!input` and each variable a formula reads through a
 * bridge. A bridged variable counts once a formula names it; the bridge itself is not in the flow.
 */
export function keysInUse(recipe: Recipe): Set<string> {
  const used = new Set<string>();
  const byVariable = new Map<string, string>();
  for (const item of recipe.ingredients) {
    for (const bridge of item.bridges ?? []) byVariable.set(bridge.variable, item.key);
  }
  walk(recipe.flow, (value) => {
    if (isInputRef(value)) {
      used.add(value[INPUT_TAG]);
      return false;
    }
    if (isTemplate(value)) {
      for (const name of variablesIn(value)) {
        const key = byVariable.get(name);
        if (key) used.add(key);
      }
    }
    return undefined;
  });
  return used;
}

/**
 * After a step went (scene E2): the ingredients that were in use before and are not any more leave
 * the recipe. Ingredients that never had a place (an author's spare one) stay.
 */
export function dropUnused(
  recipe: Recipe,
  usedBefore: ReadonlySet<string>,
): { recipe: Recipe; dropped: Ingredient[] } {
  const usedNow = keysInUse(recipe);
  const dropped = recipe.ingredients.filter(
    (item) => usedBefore.has(item.key) && !usedNow.has(item.key),
  );
  if (dropped.length === 0) return { recipe, dropped };
  const gone = new Set(dropped.map((item) => item.key));
  return {
    recipe: {
      ...recipe,
      ingredients: recipe.ingredients.filter((item) => !gone.has(item.key)),
      sections: recipe.sections.map((section) => ({
        ...section,
        inputs: section.inputs.filter((key) => !gone.has(key)),
      })),
    },
    dropped,
  };
}

/**
 * The ingredients that would leave with the subtree at `path` (the "Löschen" of a step says so
 * before): used inside it and nowhere else.
 */
export function onlyUsedIn(recipe: Recipe, path: string): Ingredient[] {
  const without = copyTree(recipe.flow);
  const parts = path.split(".");
  const last = parts.pop() ?? "";
  const parent = valueAt(without, parts.join("."));
  if (Array.isArray(parent)) parent.splice(Number(last), 1);
  else if (parent && typeof parent === "object") delete (parent as Record<string, unknown>)[last];
  else return [];
  return dropUnused({ ...recipe, flow: without }, keysInUse(recipe)).dropped;
}

/** A fixed value made open: what it becomes. */
export type OpenPlace = {
  /** Places that hold the value now (one, or all an earlier ingredient had). */
  paths: string[];
  name: string;
  selector: Selector;
  mode: typeof PLACE_MODE.optional | typeof PLACE_MODE.required;
  /** Key and words of the ingredient the places had before they were fixed. */
  key?: string;
  description?: string;
};

/**
 * "Optional" or "Pflicht" for a fixed value: it becomes an ingredient. Optional keeps the value as
 * its default; required answers it, so going back to optional can offer it again.
 */
export function openPlace(recipe: Recipe, wanted: OpenPlace): RecipeChange {
  const taken = recipe.ingredients.map((item) => item.key);
  const key =
    wanted.key && !taken.includes(wanted.key) ? wanted.key : keyFromName(wanted.name, taken);
  const value = wanted.paths.length > 0 ? valueAt(recipe.flow, wanted.paths[0] ?? "") : undefined;
  const role =
    wanted.mode === PLACE_MODE.required ? INGREDIENT_ROLE.required : INGREDIENT_ROLE.optional;
  return makeIngredient(recipe, {
    key,
    name: wanted.name,
    description: wanted.description ?? "",
    selector: wanted.selector,
    role,
    ...(role === INGREDIENT_ROLE.optional ? { default: copyTree(value ?? null) } : {}),
    paths: wanted.paths,
  });
}

/**
 * Optional ↔ required. Going to optional takes `fallback` (the value it had before) as default;
 * going to required drops the default.
 */
export function setRole(
  recipe: Recipe,
  { key, role, fallback }: { key: string; role: IngredientRole; fallback?: unknown },
): Recipe {
  return mapIngredient(recipe, key, (item) => {
    if (item.role === role) return item;
    if (role === INGREDIENT_ROLE.required) {
      const required: Ingredient = { ...item, role };
      delete required.default;
      return required;
    }
    return { ...item, role, default: copyTree(fallback ?? null) };
  });
}

/** Name, description and default of an ingredient; a default only for optional ones. */
export function editIngredient(
  recipe: Recipe,
  {
    key,
    name,
    description,
    defaultValue,
  }: { key: string; name?: string; description?: string; defaultValue?: unknown },
): Recipe {
  return mapIngredient(recipe, key, (item) => ({
    ...item,
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(defaultValue !== undefined && item.role === INGREDIENT_ROLE.optional
      ? { default: copyTree(defaultValue) }
      : {}),
  }));
}

/** "Fest": like `fixIngredient`, but also refuses places a formula reads. */
export function fixPlace(
  recipe: Recipe,
  { key, value }: { key: string; value: unknown },
): RecipeChange {
  const ingredient = recipe.ingredients.find((item) => item.key === key);
  if (ingredient && fixLockOf(ingredient) === FIX_LOCK.formula) {
    return { isOk: false, problem: "formulaNotReplaced" };
  }
  return fixIngredient(recipe, { key, value });
}

/**
 * A new required ingredient for a thing (scene E2: a new step needs a device): no place yet; the
 * step that asked for it gets `!input key`.
 */
export function newThingIngredient(
  recipe: Recipe,
  { name, selector }: { name: string; selector: Selector },
): { recipe: Recipe; key: string } {
  const key = keyFromName(
    name,
    recipe.ingredients.map((item) => item.key),
  );
  const ingredient: Ingredient = {
    key,
    name,
    description: "",
    selector: copyTree(selector),
    field: FIELD_KIND.thing,
    role: INGREDIENT_ROLE.required,
    section: null,
  };
  return { recipe: { ...recipe, ingredients: [...recipe.ingredients, ingredient] }, key };
}

function mapIngredient(
  recipe: Recipe,
  key: string,
  change: (item: Ingredient) => Ingredient,
): Recipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((item) => (item.key === key ? change(item) : item)),
  };
}
