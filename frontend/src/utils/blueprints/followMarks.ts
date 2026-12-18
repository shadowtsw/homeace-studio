import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import {
  copyTree,
  isInputRef,
  isRecord,
  isTemplate,
  valueAt,
  walk,
} from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";

/**
 * The marks `followPlaces` puts in a recipe to see where a value goes when a change moves steps:
 * put in, found again, and taken out.
 */

/** Where an origin path in the default of a place starts: `@<key>.0.delay`. */
const IN_DEFAULT = "@";

/**
 * Keys whose value a change reads ("Deaktivieren" looks at `enabled`): never under a mark. The mark of
 * such a place stands beside it, under a key of its own (`besideKey`), and goes along with the step
 * (review of Session 110, finding 4).
 */
const READ_KEYS: ReadonlySet<string> = new Set(["enabled"]);

/** The key a mark stands under beside the key it is for. */
const besideKey = (mark: string, key: string): string => `${mark}:${key}`;

/** Whether an origin path lies in the default of a place for own steps, not in the flow. */
export function isInDefault(path: string): boolean {
  return path.startsWith(IN_DEFAULT);
}

/**
 * A value a mark may stand in for without the change reading it differently: a text without
 * formula, a number or yes/no, not under a key a change reads. A formula, `null` (HA's empty list)
 * or a whole tree stays for the change to read.
 */
export function canCarryMark(key: string, value: unknown): boolean {
  if (READ_KEYS.has(key)) return false;
  if (typeof value === "string") return !isTemplate(value);
  return typeof value === "number" || typeof value === "boolean";
}

/** Every mark in the defaults of the places for own steps, at `@<key>.…`. */
export function marksInDefaults(
  recipe: Recipe,
  valueOf: ReadonlyMap<string, unknown>,
): Map<string, string[]> {
  const inDefaults = new Map<string, string[]>();
  for (const item of recipe.ingredients) {
    if (item.field !== FIELD_KIND.slot) continue;
    for (const [mark, paths] of marksIn(item.default, `${IN_DEFAULT}${item.key}`, valueOf)) {
      inDefaults.set(mark, [...(inDefaults.get(mark) ?? []), ...paths]);
    }
  }
  return inDefaults;
}

/** Every mark in a tree and the paths it stands at, in the order of the tree. */
export function marksIn(
  tree: unknown,
  at: string,
  valueOf: ReadonlyMap<string, unknown>,
): Map<string, string[]> {
  const pathsOf = new Map<string, string[]>();
  walk(
    tree,
    (value, path) => {
      if (typeof value !== "string" || !valueOf.has(value)) return;
      const place = placeOfMark({ tree, at, path, mark: value, valueOf });
      if (place !== null) pathsOf.set(value, [...(pathsOf.get(value) ?? []), place]);
    },
    at,
  );
  return pathsOf;
}

/**
 * The place a found mark is for: where it stands, or the key it stands beside. Null when the change
 * gave that key another value: it is filled now, and no longer the value the draft knew.
 */
function placeOfMark({
  tree,
  at,
  path,
  mark,
  valueOf,
}: {
  tree: unknown;
  at: string;
  path: string;
  mark: string;
  valueOf: ReadonlyMap<string, unknown>;
}): string | null {
  const beside = besideKey(mark, "");
  const start = path.lastIndexOf(beside);
  if (start < 0) return path;

  const place = path.slice(0, start) + path.slice(start + beside.length);
  const inTree = at === "" ? place : place.slice(at.length + 1);
  return valueAt(tree, inTree) === valueOf.get(mark) ? place : null;
}

/**
 * Puts `mark` at `path` and keeps the value it replaces; false when the flow has no such place, or
 * when an ingredient took it meanwhile ("Welche Zutat?"): no fixed value any more, and a mark there
 * would hide the ingredient's place from `dropUnused`. `isPlainOnly` (an automation's place): only
 * where `canCarryMark`.
 */
export function putAt({
  recipe,
  path,
  mark,
  valueOf,
  isPlainOnly,
}: {
  recipe: Recipe;
  path: string;
  mark: string;
  valueOf: Map<string, unknown>;
  isPlainOnly: boolean;
}): boolean {
  const { tree, at } = treeOf(recipe, path);
  const parts = at.split(".");
  const last = parts.pop() ?? "";
  const parent = valueAt(tree, parts.join("."));
  if (!Array.isArray(parent) && !isRecord(parent)) return false;
  const holder = parent as Record<string, unknown>;
  if (!Object.hasOwn(holder, last) || holdsInput(holder[last])) return false;
  if (isPlainOnly && !canCarryMark(last, holder[last])) return false;
  valueOf.set(mark, holder[last]);
  holder[READ_KEYS.has(last) ? besideKey(mark, last) : last] = mark;
  return true;
}

/** The tree a path points into: the flow, or the default of a place (`@key.0.delay`). */
function treeOf(recipe: Recipe, path: string): { tree: unknown; at: string } {
  if (!isInDefault(path)) return { tree: recipe.flow, at: path };
  const dot = path.indexOf(".");
  const key = path.slice(IN_DEFAULT.length, dot);
  const slot = recipe.ingredients.find(
    (item) => item.key === key && item.field === FIELD_KIND.slot,
  );
  return { tree: dot > 0 ? slot?.default : undefined, at: path.slice(dot + 1) };
}

function holdsInput(value: unknown): boolean {
  let found = false;
  walk(value, (item) => {
    if (isInputRef(item)) found = true;
    return found ? false : undefined;
  });
  return found;
}

/** The tree with each mark back at its value; one beside a key just goes. */
export function unmarked(tree: unknown, valueOf: ReadonlyMap<string, unknown>): unknown {
  if (typeof tree === "string") return valueOf.has(tree) ? copyTree(valueOf.get(tree)) : tree;
  if (Array.isArray(tree)) return tree.map((item) => unmarked(item, valueOf));
  if (!isRecord(tree)) return tree;
  return Object.fromEntries(
    Object.entries(tree)
      .filter(([key, value]) => !isBeside(key, value, valueOf))
      .map(([key, value]) => [key, unmarked(value, valueOf)]),
  );
}

const isBeside = (key: string, value: unknown, valueOf: ReadonlyMap<string, unknown>): boolean =>
  typeof value === "string" && valueOf.has(value) && key.startsWith(besideKey(value, ""));
