import { copyTree, isInputRef, isRecord, valueAt, walk } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { plainCopy } from "@/utils/plainCopy";

/** What a draft of an own blueprint knows by path: fixed values still missing, fixed ingredients. */
export type PlacesByPath<W extends { paths: string[] }> = {
  recipe: Recipe;
  missing: string[];
  was: Record<string, W>;
};

/** A change of the recipe, made on the marked copy; null when it could not be made. */
export type MarkedChange<T> = (
  marked: Recipe,
  restore: <V>(tree: V) => V,
) => { recipe: Recipe; out: T } | null;

/**
 * Runs a change that moves steps and keeps what the draft knows by path on its step (review
 * 16.12., finding 2): a fixed value still missing stays missing, and an ingredient made fixed opens
 * again at its places, when steps before it move, go or come; a copied step takes both along. Each
 * such value is swapped for a mark of its own, the change runs, the marks are found where they went
 * and their values come back; a mark that left with its step is dropped. `restore` gives the values
 * back in what the change takes out of the flow (the steps of a new place). Answers what the change
 * answers; null leaves the draft as it was.
 */
export function followPlaces<W extends { paths: string[] }, T>(
  draft: PlacesByPath<W>,
  change: MarkedChange<T>,
): T | null {
  const token = `homeace-follow-${Math.random().toString(36).slice(2)}-`;
  const marked = plainCopy(draft.recipe);
  const valueOf = new Map<string, unknown>();
  const markAt = new Map<string, string>();
  const paths = [...draft.missing, ...Object.values(draft.was).flatMap((item) => item.paths)];
  for (const path of new Set(paths)) {
    const mark = `${token}${markAt.size}`;
    if (!putAt(marked.flow, path, mark, valueOf)) continue;
    markAt.set(path, mark);
  }
  const restore = <V>(tree: V): V => unmarked(tree, valueOf) as V;
  const done = change(marked, restore);
  if (done === null) return null;

  const pathsOf = new Map<string, string[]>();
  walk(done.recipe.flow, (value, path) => {
    if (typeof value === "string" && valueOf.has(value)) {
      pathsOf.set(value, [...(pathsOf.get(value) ?? []), path]);
    }
  });
  const moved = (old: string[]) => old.flatMap((path) => pathsOf.get(markAt.get(path) ?? "") ?? []);
  draft.recipe = restore(done.recipe);
  draft.missing = moved(draft.missing);
  draft.was = Object.fromEntries(
    Object.entries(draft.was).map(([key, item]) => [key, { ...item, paths: moved(item.paths) }]),
  );
  return done.out;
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
 * would hide the ingredient's place from `dropUnused`.
 */
function putAt(flow: unknown, path: string, mark: string, valueOf: Map<string, unknown>): boolean {
  const parts = path.split(".");
  const last = parts.pop() ?? "";
  const parent = valueAt(flow, parts.join("."));
  if (!Array.isArray(parent) && !isRecord(parent)) return false;
  const holder = parent as Record<string, unknown>;
  if (!Object.hasOwn(holder, last) || holdsInput(holder[last])) return false;
  valueOf.set(mark, holder[last]);
  holder[last] = mark;
  return true;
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
