// Copied from core/blueprints/recipe/ownEdit.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { FIELD_KIND, INPUT_TAG, type InputRef, type Selector } from "../import/blueprintFormat";
import { variablesIn } from "../import/formulas";
import {
  fixIngredient,
  INGREDIENT_ROLE,
  keyFromName,
  makeIngredient,
  RECIPE_PROBLEM,
  type Ingredient,
  type IngredientRole,
  type Recipe,
  type RecipeChange,
  type RecipeProblem,
} from "./recipe";
import { THING_SELECTORS } from "../import/selectors";
import {
  copyTree,
  FORBIDDEN_KEYS,
  inputRef,
  isInputRef,
  isRecord,
  isTemplate,
  valueAt,
  walk,
  type Raw,
} from "../import/tree";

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

/** Whether the place of an ingredient must be filled in (required) or may stay empty (optional). */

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
  return keysIn(recipe, recipe.flow);
}

/** The ingredients a part of the flow uses: its `!input`s and the variables its formulas read. */
function keysIn(recipe: Recipe, tree: unknown): Set<string> {
  const used = new Set<string>();
  const byVariable = new Map<string, string>();
  for (const item of recipe.ingredients) {
    for (const bridge of item.bridges ?? []) byVariable.set(bridge.variable, item.key);
  }
  walk(tree, (value) => {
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

// ---- The order of the ingredients (0.17.0, Fund 22) --------------------------------------------

/** Which side of its neighbour an ingredient is put on. */
export type MoveSide = "before" | "after";

export type IngredientMove = { key: string; target: string; side: MoveSide };

/**
 * Why an ingredient cannot go next to another: it is that one itself, or the two sit in different
 * sections of the blueprint (a section is a group of its own in HA's form).
 */
export const MOVE_REFUSAL = { self: "self", section: "section", unknown: "unknown" } as const;
export type MoveRefusal = (typeof MOVE_REFUSAL)[keyof typeof MOVE_REFUSAL];

function reordered(list: readonly string[], { key, target, side }: IngredientMove): string[] {
  const rest = list.filter((item) => item !== key);
  const at = rest.indexOf(target);
  if (at < 0) return [...list];
  rest.splice(side === "before" ? at : at + 1, 0, key);
  return rest;
}

/** Whether an ingredient may go next to another, and if not, why. */
export function moveRefusal(
  recipe: Recipe,
  { key, target }: Pick<IngredientMove, "key" | "target">,
): MoveRefusal | null {
  const own = recipe.ingredients.find((item) => item.key === key);
  const next = recipe.ingredients.find((item) => item.key === target);
  if (!own || !next) return MOVE_REFUSAL.unknown;
  if (key === target) return MOVE_REFUSAL.self;
  return own.section === next.section ? null : MOVE_REFUSAL.section;
}

/**
 * Puts an ingredient before or after another. The order of `ingredients` is the order of the
 * blueprint's `input:` in HA, so HA's own form shows it the same way; inside a section the
 * section's own list of inputs says it. A refused move answers the recipe as it was.
 */
export function moveIngredient(recipe: Recipe, move: IngredientMove): Recipe {
  if (moveRefusal(recipe, move) !== null) return recipe;
  const byKey = new Map(recipe.ingredients.map((item) => [item.key, item]));
  const section = byKey.get(move.key)?.section ?? null;
  const order = reordered(
    recipe.ingredients.map((item) => item.key),
    move,
  );

  return {
    ...recipe,
    ingredients: order.flatMap((key) => {
      const item = byKey.get(key);
      return item ? [item] : [];
    }),
    sections: recipe.sections.map((item) =>
      item.key === section ? { ...item, inputs: reordered(item.inputs, move) } : item,
    ),
  };
}

// ---- Places for own steps (0.17-Fund 15) -------------------------------------------------------

/** The selector of a place for own steps HomeAce makes: HA's action selector, no options. */
export const STEPS_SELECTOR: Selector = { kind: "action", options: {} };

/**
 * A place for own steps as HomeAce writes it into a list of steps: a step of its own that runs them
 * (HA's `sequence`), so the list stays a list of steps whatever the place holds. The demo's
 * blueprint and the HA check write it the same way; HA takes `sequence: []` for an empty place.
 */
export function stepsPlace(key: string): Raw {
  return { sequence: inputRef(key) };
}

/** The keys of the recipe's places for own steps. */
function slotKeys(recipe: Recipe): Set<string> {
  return new Set(
    recipe.ingredients.filter((item) => item.field === FIELD_KIND.slot).map((item) => item.key),
  );
}

/** The `!input` a step is, or the one its `sequence` holds when that is its only key. */
function placeRefOfStep(step: unknown): InputRef | null {
  if (isInputRef(step)) return step;
  const isSequenceOnly = isRecord(step) && Object.keys(step).length === 1;
  return isSequenceOnly && isInputRef(step.sequence) ? step.sequence : null;
}

/**
 * The place for own steps a step of a list stands for (`- sequence: !input x`, or `- !input x` as
 * some authors write it); null for any other step.
 */
export function slotKeyOfStep(recipe: Recipe, step: unknown): string | null {
  const ref = placeRefOfStep(step);
  if (!ref) return null;
  const key = ref[INPUT_TAG];
  return slotKeys(recipe).has(key) ? key : null;
}

/** The ingredients steps use (by `!input` or a formula's variable), in the recipe's order. */
export function ingredientsUsedBy(recipe: Recipe, steps: unknown): Ingredient[] {
  const keys = keysIn(recipe, steps);
  return recipe.ingredients.filter((item) => keys.has(item.key));
}

/** The steps a place's default holds: HA takes one step alone, too. */
export function defaultSteps(ingredient: Ingredient): Raw[] {
  const value = ingredient.default;
  if (Array.isArray(value)) return copyTree(value.filter(isRecord));
  return isRecord(value) ? [copyTree(value)] : [];
}

export type NewSlot = {
  /** The list of steps (dotted path of the recipe's flow). */
  listPath: string;
  /** The first step that goes into the place, or where an empty one goes. */
  from: number;
  /** How many steps go in; 0 adds an empty place at `from` (way A). */
  count: number;
  name: string;
  /** The steps stay as the place's default (way C); else it is empty, HA's `[]` (ways A, B). */
  keepSteps?: boolean;
};

/** A change of a place for own steps: the recipe, the place's key, the steps that went or came. */
export type SlotChange =
  | { isOk: true; recipe: Recipe; key: string; steps: Raw[] }
  | { isOk: false; problem: RecipeProblem };

/**
 * "Zum Platz für eigene Schritte machen" (0.17-Fund 15): the steps leave the flow, a place for own
 * steps stands where they stood, and a new optional ingredient with HA's action selector holds them
 * as its default (way C) or nothing (way B, `[]`; way A takes no steps). Never required: an
 * automation that sets nothing runs the default. Ingredients the steps used and nothing else does
 * are still in the recipe; `dropUnused` takes them out.
 */
export function makeSlot(recipe: Recipe, wanted: NewSlot): SlotChange {
  const noValue = { isOk: false, problem: RECIPE_PROBLEM.noValue } as const;
  const { from, count } = wanted;
  if (!Number.isInteger(from) || !Number.isInteger(count) || from < 0 || count < 0) return noValue;

  const flow = copyTree(recipe.flow);
  let list = valueAt(flow, wanted.listPath);
  // A list that is a place as a whole gets that place as a step of its own, then the new one
  const whole = isInputRef(list) ? slotKeyOfStep(recipe, list) : null;
  if (whole !== null && count === 0) {
    list = [stepsPlace(whole)];
    if (!setInFlow(flow, wanted.listPath, list)) return noValue;
  }
  // A list not written yet ("Sonst" of a Wenn) takes an empty place
  if (list === undefined && count === 0 && from === 0) {
    const parts = wanted.listPath.split(".");
    const last = parts.pop() ?? "";
    const parent = valueAt(flow, parts.join("."));
    if (!isRecord(parent) || FORBIDDEN_KEYS.has(last) || /^\d+$/.test(last)) return noValue;
    list = [];
    parent[last] = list;
  }
  if (!Array.isArray(list) || from + count > list.length) return noValue;

  const steps = list.slice(from, from + count) as unknown[];
  if (steps.some((step) => !isRecord(step) || slotKeyOfStep(recipe, step) !== null)) {
    return noValue;
  }
  if (wanted.keepSteps && ingredientsUsedBy(recipe, steps).length > 0) {
    return { isOk: false, problem: RECIPE_PROBLEM.stepsUseIngredient };
  }

  const key = keyFromName(
    wanted.name,
    recipe.ingredients.map((item) => item.key),
  );
  list.splice(from, count, stepsPlace(key));
  const ingredient: Ingredient = {
    key,
    name: wanted.name,
    description: "",
    selector: copyTree(STEPS_SELECTOR),
    field: FIELD_KIND.slot,
    role: INGREDIENT_ROLE.optional,
    default: wanted.keepSteps ? copyTree(steps) : [],
    section: null,
  };
  return {
    isOk: true,
    key,
    steps: copyTree(steps) as Raw[],
    recipe: { ...recipe, flow, ingredients: [...recipe.ingredients, ingredient] },
  };
}

/**
 * "Wieder zu festen Schritten machen" (0.17-Fund 15): the place at `index` of the list (or the list
 * itself, when the whole list is the place) gives way to the steps of its default; an empty default
 * leaves nothing there. The ingredient goes once it has no place left.
 */
export function unmakeSlot(
  recipe: Recipe,
  { listPath, index }: { listPath: string; index: number },
): SlotChange {
  const flow = copyTree(recipe.flow);
  const node = valueAt(flow, listPath);
  const isWhole = isInputRef(node);
  let key: string | null = null;
  if (isWhole) key = slotKeyOfStep(recipe, node);
  else if (Array.isArray(node)) key = slotKeyOfStep(recipe, node[index]);
  const ingredient = recipe.ingredients.find((item) => item.key === key);
  if (key === null || !ingredient) return { isOk: false, problem: RECIPE_PROBLEM.noIngredient };

  const steps = defaultSteps(ingredient);
  if (isWhole) {
    if (!setInFlow(flow, listPath, copyTree(steps))) {
      return { isOk: false, problem: RECIPE_PROBLEM.noValue };
    }
  } else if (Array.isArray(node)) {
    node.splice(index, 1, ...copyTree(steps));
  }

  const changed = dropUnused({ ...recipe, flow }, new Set([key])).recipe;
  return { isOk: true, recipe: changed, key, steps };
}

/** Sets a value at a dotted path whose parent is a mapping; false when there is none. */
function setInFlow(flow: Raw, path: string, value: unknown): boolean {
  const parts = path.split(".");
  const last = parts.pop() ?? "";
  const parent = valueAt(flow, parts.join("."));
  if (Array.isArray(parent) && /^\d+$/.test(last)) {
    parent[Number(last)] = value;
    return true;
  }
  if (!isRecord(parent) || FORBIDDEN_KEYS.has(last)) return false;
  parent[last] = value;
  return true;
}

/**
 * Steps of the recipe as an automation has them: every `!input` replaced by its value ("Blueprint
 * daraus machen": the steps that became a place go back into the automation when it switches over).
 * Null when an ingredient they use has no value.
 */
export function withValues(tree: unknown, values: Raw): unknown {
  let isComplete = true;
  const fill = (node: unknown): unknown => {
    if (isInputRef(node)) {
      const value = Object.prototype.hasOwnProperty.call(values, node[INPUT_TAG])
        ? values[node[INPUT_TAG]]
        : undefined;
      if (value === undefined) isComplete = false;
      return copyTree(value);
    }
    if (Array.isArray(node)) return node.map(fill);
    if (isRecord(node)) {
      return Object.fromEntries(Object.entries(node).map(([key, inner]) => [key, fill(inner)]));
    }
    return node;
  };
  const filled = fill(tree);
  return isComplete ? filled : null;
}
