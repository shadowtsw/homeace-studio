import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import {
  copyTree,
  isEmptyValue,
  isInputRef,
  isRecord,
  isTemplate,
  valueAt,
  walk,
} from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { plainCopy } from "@/utils/plainCopy";

/** What a draft of an own blueprint knows by path: fixed values still missing, fixed ingredients. */
export type PlacesByPath<W extends { paths: string[] }> = {
  recipe: Recipe;
  missing: string[];
  was: Record<string, W>;
  /**
   * Made from an automation: where each value of the flow stood in the automation, path → path
   * (counter-review G14). A path of the default of a place for own steps starts with `@key.`.
   */
  origins?: Record<string, string>;
};

/** A change of the recipe, made on the marked copy; null when it could not be made. */
export type MarkedChange<T> = (
  marked: Recipe,
  restore: <V>(tree: V) => V,
) => { recipe: Recipe; out: T } | null;

/** Where an origin path in the default of a place starts: `@<key>.0.delay`. */
const IN_DEFAULT = "@";

/** Keys whose value a change reads ("Deaktivieren" looks at `enabled`): never under a mark. */
const READ_KEYS: ReadonlySet<string> = new Set(["enabled"]);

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

/**
 * Runs a change that moves steps and keeps what the draft knows by path on its step (review
 * 16.12., finding 2): a fixed value still missing stays missing, and an ingredient made fixed opens
 * again at its places, when steps before it move, go or come; a copied step takes both along. Each
 * such value is swapped for a mark of its own, the change runs, the marks are found where they went
 * and their values come back; a mark that left with its step is dropped. `restore` gives the values
 * back in what the change takes out of the flow (the steps of a new place). Answers what the change
 * answers; null leaves the draft as it was.
 *
 * The automation's places (`origins`, counter-review G14) follow the same way, also into the
 * default of a place and back out of it ("Bisherige Schritte als Vorgabe", then "Wieder zu festen
 * Schritten machen"). A copied step keeps the place of its original (owner 17.12.): switching over
 * gives it the original's value of the automation. Only plain values carry such a mark: a formula or
 * an `!input` stays, so the change still sees what they read.
 */
export function followPlaces<W extends { paths: string[] }, T>(
  draft: PlacesByPath<W>,
  change: MarkedChange<T>,
): T | null {
  const token = `homeace-follow-${Math.random().toString(36).slice(2)}-`;
  const marked = plainCopy(draft.recipe);
  const valueOf = new Map<string, unknown>();
  const markAt = new Map<string, string>();
  const known = new Set([
    ...draft.missing,
    ...Object.values(draft.was).flatMap((item) => item.paths),
  ]);
  const origins = draft.origins ?? {};
  // Shallow ones first: a path inside a marked value rides on that mark
  const paths = [...new Set([...known, ...Object.keys(origins)])].sort(byDepth);
  for (const path of paths) {
    if (carrierOf(path, markAt) !== null) continue;
    const mark = `${token}${markAt.size}`;
    if (!putAt({ recipe: marked, path, mark, valueOf, isPlainOnly: !known.has(path) })) continue;
    markAt.set(path, mark);
  }
  const restore = <V>(tree: V): V => unmarked(tree, valueOf) as V;
  const done = change(marked, restore);
  if (done === null) return null;

  const inFlow = marksIn(done.recipe.flow, "", valueOf);
  const inDefaults = marksInDefaults(done.recipe, valueOf);
  // Every place a mark went to (copies too); `withDefaults`: also into the default of a place
  const moved = (old: string[], withDefaults = false) =>
    old.flatMap((path) => {
      const carrier = carrierOf(path, markAt);
      if (!carrier) return [];
      const flow = inFlow.get(carrier.mark) ?? [];
      const places = withDefaults ? [...flow, ...(inDefaults.get(carrier.mark) ?? [])] : flow;
      return places.map((at) => at + carrier.rest);
    });
  draft.recipe = restore(done.recipe);
  draft.missing = moved(draft.missing);
  // An ingredient made fixed opens again with its key after its step went into a place and back
  // (G14 review, H1); `reopenPaths` passes over its paths while they stand in a default
  draft.was = Object.fromEntries(
    Object.entries(draft.was).map(([key, item]) => [
      key,
      { ...item, paths: moved(item.paths, true) },
    ]),
  );
  if (draft.origins) {
    const next: Record<string, string> = {};
    for (const [path, origin] of Object.entries(origins)) {
      for (const at of moved([path], true)) next[at] = origin;
    }
    draft.origins = next;
  }
  return done.out;
}

/**
 * A value of the flow set on its own, no step moving: filled, it is no longer missing. Taken out
 * (`undefined`: "Sonst" removed, 0.17.0 Fund 39), what stood inside it goes along, so a fixed
 * value of a step that is gone neither stays missing (and blocks saving) nor opens again.
 */
export function followSet<W extends { paths: string[] }>(
  draft: PlacesByPath<W>,
  { path, value }: { path: string; value: unknown },
): void {
  if (!isEmptyValue(value)) draft.missing = draft.missing.filter((item) => item !== path);
  if (value !== undefined) return;
  const isKept = (item: string): boolean => !item.startsWith(`${path}.`);
  draft.missing = draft.missing.filter(isKept);
  draft.was = Object.fromEntries(
    Object.entries(draft.was).map(([key, item]) => [
      key,
      { ...item, paths: item.paths.filter(isKept) },
    ]),
  );
  if (draft.origins) {
    draft.origins = Object.fromEntries(Object.entries(draft.origins).filter(([at]) => isKept(at)));
  }
}

/** Every mark in the defaults of the places for own steps, at `@<key>.…`. */
function marksInDefaults(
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
function marksIn(
  tree: unknown,
  at: string,
  valueOf: ReadonlyMap<string, unknown>,
): Map<string, string[]> {
  const pathsOf = new Map<string, string[]>();
  walk(
    tree,
    (value, path) => {
      if (typeof value === "string" && valueOf.has(value)) {
        pathsOf.set(value, [...(pathsOf.get(value) ?? []), path]);
      }
    },
    at,
  );
  return pathsOf;
}

/** The marked path a path rides on (itself, or one above it), and the rest of the path below it. */
function carrierOf(
  path: string,
  markAt: ReadonlyMap<string, string>,
): { mark: string; rest: string } | null {
  for (let end = path.length; end > 0; end = path.lastIndexOf(".", end - 1)) {
    const mark = markAt.get(path.slice(0, end));
    if (mark !== undefined) return { mark, rest: path.slice(end) };
  }
  return null;
}

function byDepth(a: string, b: string): number {
  return a.split(".").length - b.split(".").length;
}

/**
 * Whether a fixed value still missing stands in `count` steps of the list at `listPath` from
 * `from`. Such steps cannot become the default of a place: the mark of the missing value is never
 * found in a default, so the value would be saved empty there (counter-review G2).
 */
export function isMissingIn(
  missing: readonly string[],
  {
    listPath,
    from,
    count,
  }: { listPath: readonly (string | number)[]; from: number; count: number },
): boolean {
  const prefix = `${listPath.join(".")}.`;
  return missing.some((path) => {
    if (!path.startsWith(prefix)) return false;
    const index = Number(path.slice(prefix.length).split(".")[0]);
    return index >= from && index < from + count;
  });
}

/**
 * Puts `mark` at `path` and keeps the value it replaces; false when the flow has no such place, or
 * when an ingredient took it meanwhile ("Welche Zutat?"): no fixed value any more, and a mark there
 * would hide the ingredient's place from `dropUnused`. `isPlainOnly` (an automation's place): only
 * where `canCarryMark`.
 */
function putAt({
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
  holder[last] = mark;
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

/** The tree with each mark back at its value. */
function unmarked(tree: unknown, valueOf: ReadonlyMap<string, unknown>): unknown {
  if (typeof tree === "string") return valueOf.has(tree) ? copyTree(valueOf.get(tree)) : tree;
  if (Array.isArray(tree)) return tree.map((item) => unmarked(item, valueOf));
  if (!isRecord(tree)) return tree;
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [key, unmarked(value, valueOf)]),
  );
}
