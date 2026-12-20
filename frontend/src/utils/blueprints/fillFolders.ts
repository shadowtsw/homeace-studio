import type { FillScope } from "./fillCandidates";

/** Is a thing's folder the folder `path` or lies below it? `path` null: the thing has no folder. */
export const inFolder = (categoryPath: string | null, path: string | null): boolean =>
  path === null
    ? categoryPath === null
    : categoryPath === path || (categoryPath?.startsWith(`${path}/`) ?? false);

/**
 * The folder a device stands in: where its entities are, once and not twice. With a folder chosen
 * on the left only those inside it count; of several the innermost (deepest) wins, then by name.
 * Null when none of its entities lies in a folder (0.17.1, Code-Prüfung).
 */
export function innermostFolder({
  folders,
  scope,
}: {
  folders: readonly (string | null)[];
  scope: FillScope;
}): string | null {
  const inScope = folders.filter(
    (path): path is string =>
      path !== null &&
      (scope.kind !== "folder" || scope.path === null || inFolder(path, scope.path)),
  );
  const depth = (path: string): number => path.split("/").length;

  return inScope.sort((a, b) => depth(b) - depth(a) || a.localeCompare(b))[0] ?? null;
}
