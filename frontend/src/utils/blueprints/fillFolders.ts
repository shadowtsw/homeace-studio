import { CATEGORY_FILTER } from "@/constants/entries";
import { areaOfFilter } from "@/utils/entries/entryFilter";

/** Where the navigation narrows the list to: everything, one area, or one folder. */
export type FillScope =
  | { kind: "all" }
  | { kind: "area"; areaId: string | null }
  | { kind: "folder"; path: string | null };

/** The navigation's pick as a scope; special nodes (Alle, Favoriten, Blueprints …) narrow nothing. */
export function scopeOf(category: string): FillScope {
  const areaId = areaOfFilter(category);
  if (areaId !== undefined) return { kind: "area", areaId };
  if (category === CATEGORY_FILTER.uncategorized) return { kind: "folder", path: null };
  if (category.startsWith("__")) return { kind: "all" };
  return { kind: "folder", path: category };
}

/** Is a thing's folder the folder `path` or lies below it? `path` null: the thing has no folder. */
export const inFolder = (categoryPath: string | null, path: string | null): boolean =>
  path === null
    ? categoryPath === null
    : categoryPath === path || (categoryPath?.startsWith(`${path}/`) ?? false);

/** Whether a thing lies where the navigation points (a folder with its subfolders, an area, or all). */
export function isInScope(
  thing: { areaId: string | null; folder: string | null },
  scope: FillScope,
): boolean {
  if (scope.kind === "all") return true;
  return scope.kind === "area" ? thing.areaId === scope.areaId : inFolder(thing.folder, scope.path);
}

/**
 * The folders of a device's entities that count: with a folder chosen on the left only those
 * inside it, with "Ohne Ordner" none (the list says "no folder", so no name of one stands there).
 */
export function foldersInScope({
  folders,
  scope,
}: {
  folders: readonly (string | null)[];
  scope: FillScope;
}): string[] {
  if (scope.kind === "folder" && scope.path === null) return [];

  return folders.filter(
    (path): path is string =>
      path !== null && (scope.kind !== "folder" || inFolder(path, scope.path)),
  );
}

const depthOf = (path: string): number => path.split("/").length;

/** Of several folders the innermost (deepest), by name on a tie; null when there is none. */
export function innermostFolder(folders: readonly string[]): string | null {
  return [...folders].sort((a, b) => depthOf(b) - depthOf(a) || a.localeCompare(b))[0] ?? null;
}
