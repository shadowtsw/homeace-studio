import { sameConfig } from "../common/utils/same-config";
import { FIELD_KIND, INPUT_TAG, MAX_TEXT_LENGTH } from "../core/blueprints/import/blueprintFormat";
import { isMultiple } from "../core/blueprints/import/selectors";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import {
  FORBIDDEN_KEYS,
  isEmptyValue,
  isRecord,
  isTemplate,
  own,
  type Raw,
} from "../core/blueprints/import/tree";

/**
 * The values of a blueprint automation or script (A3 "Ausfüllen", A4 "Werte ändern") come from the
 * browser and go into HA's automations.yaml / scripts.yaml. Before that they are copied into a fresh
 * object of plain JSON: only the blueprint's own inputs, within limits, without `!input` keys. What
 * a value means (a lamp where a motion sensor belongs) is core `buildForm`'s part, which only warns.
 */

/** Deepest nesting of one value; HA's own selectors need four (a target with lists). */
export const MAX_VALUE_DEPTH = 20;
/** Parts of all values together. */
export const MAX_VALUE_NODES = 5_000;
/**
 * A value typed as YAML (selector `object`, 0.17 point 6); the largest default of such an input in
 * 621 community blueprints is well under 2 KB.
 */
export const MAX_YAML_VALUE_BYTES = 32 * 1024;

export const VALUES_PROBLEM = {
  /** Not an object of input keys. */
  notAnObject: "notAnObject",
  /** A key the blueprint has no input for. */
  unknownInput: "unknownInput",
  /** Something that is no plain JSON, an `!input` key or a key that reaches the prototype. */
  notPlain: "notPlain",
  /** Too deep, too many parts or a text too long. */
  limit: "limit",
  /** A place for own steps (`action`, `condition`, `trigger`) holds no list of steps. */
  notSteps: "notSteps",
} as const;
export type ValuesProblem = (typeof VALUES_PROBLEM)[keyof typeof VALUES_PROBLEM];

export type ValuesCheck =
  { isOk: true; values: Raw } | { isOk: false; problem: ValuesProblem; input?: string };

class RefusedValue extends Error {
  constructor(readonly problem: ValuesProblem) {
    super(problem);
  }
}

/**
 * A fresh copy of the values for these input keys. An empty value (null, "", [] or {}) is left out,
 * so HA takes the input's default instead of an empty one; a target that names nothing is left out
 * after it (`checkValues` knows the selectors). A place for own steps (`slotKeys`) holds
 * a list of steps, each a mapping (HA also takes one alone); one for conditions (`conditionKeys`) a
 * formula as a plain text as well, as HA does. What a step does, HA checks. The empty list of a choice
 * of several (`choiceKeys`) stays: whether it is an answer depends on the default (`isNoneChosen`).
 */
export function cleanValues({
  values,
  keys,
  slotKeys = [],
  conditionKeys = [],
  choiceKeys = [],
}: {
  values: unknown;
  keys: string[];
  slotKeys?: string[];
  conditionKeys?: string[];
  choiceKeys?: string[];
}): ValuesCheck {
  if (!isPlainRecord(values)) return { isOk: false, problem: VALUES_PROBLEM.notAnObject };

  const known = new Set(keys);
  const slots = new Set(slotKeys);
  const conditions = new Set(conditionKeys);
  const choices = new Set(choiceKeys);
  const clean: Raw = {};
  let nodes = 0;

  const copy = (value: unknown, depth: number): unknown => {
    nodes += 1;
    if (nodes > MAX_VALUE_NODES || depth > MAX_VALUE_DEPTH)
      throw new RefusedValue(VALUES_PROBLEM.limit);
    if (typeof value === "string") {
      if (value.length > MAX_TEXT_LENGTH) throw new RefusedValue(VALUES_PROBLEM.limit);
      return value;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new RefusedValue(VALUES_PROBLEM.notPlain);
      return value;
    }
    if (typeof value === "boolean" || value === null) return value;
    if (Array.isArray(value)) return value.map((item) => copy(item, depth + 1));
    if (!isPlainRecord(value)) throw new RefusedValue(VALUES_PROBLEM.notPlain);

    const object: Raw = {};
    for (const key of Object.keys(value)) {
      if (key === INPUT_TAG || FORBIDDEN_KEYS.has(key))
        throw new RefusedValue(VALUES_PROBLEM.notPlain);
      if (key.length > MAX_TEXT_LENGTH) throw new RefusedValue(VALUES_PROBLEM.limit);
      object[key] = copy(value[key], depth + 1);
    }
    return object;
  };

  for (const key of Object.keys(values)) {
    if (!known.has(key) || FORBIDDEN_KEYS.has(key))
      return { isOk: false, problem: VALUES_PROBLEM.unknownInput, input: key.slice(0, 100) };
    try {
      const value = copy(values[key], 1);
      const isEmptyList = Array.isArray(value) && value.length === 0;
      if (isEmptyValue(value) && !(isEmptyList && choices.has(key))) continue;
      if (slots.has(key) && !isSteps(value, conditions.has(key))) {
        return { isOk: false, problem: VALUES_PROBLEM.notSteps, input: key };
      }
      clean[key] = value;
    } catch (error) {
      if (error instanceof RefusedValue) return { isOk: false, problem: error.problem, input: key };
      throw error;
    }
  }

  return { isOk: true, values: clean };
}

/**
 * `cleanValues` for the ingredients of a recipe. A value of `before` (what the flow has in HA) for an
 * ingredient the blueprint no longer has passes as long as it is unchanged: it has no effect, and it
 * stays until someone removes it (0.18, Fund 179).
 */
export function cleanRecipeValues({
  recipe,
  values,
  before = {},
}: {
  recipe: Recipe;
  values: unknown;
  before?: Raw;
}): ValuesCheck {
  const sent = isRecord(values) ? values : {};
  const unchanged = Object.keys(before).filter(
    (key) => Object.hasOwn(sent, key) && sameConfig(own(sent, key), own(before, key)),
  );
  const keysOf = (items: Recipe["ingredients"]): string[] => items.map((item) => item.key);
  const slots = recipe.ingredients.filter((item) => item.field === FIELD_KIND.slot);

  return cleanValues({
    values,
    keys: [...keysOf(recipe.ingredients), ...unchanged],
    slotKeys: keysOf(slots),
    conditionKeys: keysOf(slots.filter((item) => item.selector.kind === "condition")),
    choiceKeys: keysOf(
      recipe.ingredients.filter(
        (item) => item.field === FIELD_KIND.select && isMultiple(item.selector),
      ),
    ),
  });
}

/** An object as JSON makes it: no class, no getters of its own kind (also from another realm). */
function isPlainRecord(value: unknown): value is Raw {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

/** One step (a mapping; among conditions also a formula as text) or a list of them. */
function isSteps(value: unknown, isCondition: boolean): boolean {
  const list: unknown[] = Array.isArray(value) ? value : [value];
  return list.every((item) => isPlainRecord(item) || (isCondition && isTemplate(item)));
}
