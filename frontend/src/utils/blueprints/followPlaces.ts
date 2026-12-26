import { isEmptyValue, valueAt } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { NULL_FIELDS, OPPOSITE } from "@/utils/flow/toDisplayFlow/classicChips";
import { plainCopy } from "@/utils/plainCopy";

import { marksIn, marksInDefaults, putAt, unmarked } from "./followMarks";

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

const isNoValue = (value: unknown): boolean => value === null || value === "";

/** Whether the opposite field of a path ("nicht zu" for "zu") holds a value now. */
function isInOpposite(recipe: Recipe, path: string): boolean {
  const parts = path.split(".");
  const opposite = OPPOSITE[parts.pop() ?? ""];
  return (
    opposite !== undefined && !isEmptyValue(valueAt(recipe.flow, [...parts, opposite].join(".")))
  );
}

/**
 * A value of the flow set on its own, no step moving: filled, it is no longer missing, and neither
 * is a part of it the new value fills (a whole duration given for its missing minutes, 0.17.3). A
 * `null` HA reads as a value counts ("beliebiger Zustand"). Taken out (`undefined`: "Sonst"
 * removed, 0.17.0 Fund 39), what stood inside it goes along, so a fixed value of a step that is
 * gone neither stays missing (and blocks saving) nor opens again. A value cleared itself stays
 * missing, unless it went to its opposite field: "ist nicht" writes `not_to` and takes out `to`
 * (0.17.3).
 */
export function followSet<W extends { paths: string[] }>(
  draft: PlacesByPath<W>,
  { path, value }: { path: string; value: unknown },
): void {
  const isNullValue = value === null && NULL_FIELDS.has(path.split(".").at(-1) ?? "");
  const below = (item: string): string | null =>
    item.startsWith(`${path}.`) ? item.slice(path.length + 1) : null;
  if (!isEmptyValue(value) || isNullValue) {
    const isFilled = (item: string): boolean => {
      const rest = below(item);
      return item === path || (rest !== null && !isNoValue(valueAt(value, rest)));
    };
    draft.missing = draft.missing.filter((item) => !isFilled(item));
  }
  if (value !== undefined) return;
  const isKept = (item: string): boolean => below(item) === null;
  const isMoved = (item: string): boolean => item === path && isInOpposite(draft.recipe, path);
  draft.missing = draft.missing.filter((item) => isKept(item) && !isMoved(item));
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
