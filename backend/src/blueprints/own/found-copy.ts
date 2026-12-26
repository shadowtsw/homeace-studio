import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { BlueprintSummary } from "../blueprints.model";
import { copyNameOf } from "../repositories/own-history-files";
import { unfrozenTexts } from "./frozen-copy";
import { isUntouchedHistory, type OwnHistory, type OwnVersion } from "./own-history";

/**
 * Frozen copies found in HA without a history that knows them (Fund 118). The versions of an own
 * blueprint live in the data folder of each app, its files in HA's blueprint folder that all apps
 * share: the Stable app, the Preview and a DEV app each see the copies the others wrote. A file is
 * such a copy only when all three hold, so a blueprint the user named "Bad v2" stays one of its own:
 * - its path is named like a copy of a main file (`homeace/bad_v6.yaml`, `copyNameOf`),
 * - that main file is in HA,
 * - its name and description are exactly those of a copy of that version (`unfrozenTexts`).
 * All of it lies in HA's own fields of the files, never in a live state.
 */
export type FoundCopy = {
  domain: BlueprintDomain;
  path: string;
  /** The version in the copy's name and note. */
  number: number;
  mainPath: string;
  /** The main file's name in HA's list. */
  mainName: string;
};

/** What finding needs of a file: HA's list row (a missing one stands for a file that is gone). */
export type FileRow = Pick<
  BlueprintSummary,
  "domain" | "path" | "name" | "description" | "isOwn"
> & {
  isMissing?: boolean;
};

/** The frozen copies among the files of one domain, whether a history knows them or not. */
export function foundCopies(rows: readonly FileRow[]): FoundCopy[] {
  const present = new Map(
    rows.filter((row) => row.isOwn && !row.isMissing).map((r) => [r.path, r]),
  );
  const found: FoundCopy[] = [];
  for (const row of present.values()) {
    const name = copyNameOf(row.path);
    const main = name ? present.get(name.main) : undefined;
    if (!name || !main) continue;
    if (!unfrozenTexts({ name: row.name, description: row.description, number: name.number })) {
      continue;
    }
    const { domain, path } = row;
    found.push({ domain, path, number: name.number, mainPath: main.path, mainName: main.name });
  }
  // A copy of a copy is never written; such a "main file" is a copy itself
  const paths = new Set(found.map((copy) => copy.path));
  return found.filter((copy) => !paths.has(copy.mainPath));
}

/**
 * The found copies of one main file the first look builds in: of two of one number (`_v6` from the
 * Preview, `_v6_2` from Stable) the first path counts, compared as plain text (`_v6.yaml` before
 * `_v6_2.yaml`, in every locale). The list marks the other one as another app's (`isForeign`), so
 * both say the same before and after that look.
 */
export function copiesBuiltIn(copies: readonly FoundCopy[]): FoundCopy[] {
  const first = new Map<number, FoundCopy>();
  for (const copy of [...copies].sort(byPath)) {
    if (!first.has(copy.number)) first.set(copy.number, copy);
  }
  return [...first.values()];
}

/** Paths compared as plain text, the same in every locale. */
export function byPath(a: { path: string }, b: { path: string }): number {
  if (a.path === b.path) return 0;
  return a.path < b.path ? -1 : 1;
}

/**
 * Whether a history is built again from these copies: only one begun by itself, and only when a copy
 * is newer than its one version. A copy of that version itself is one HA wrote after it gave no
 * answer (Fund 85): the next save takes it as that version's copy, nothing is built.
 */
export function buildsAgain({
  isUntouched,
  latest,
  copies,
}: {
  isUntouched: boolean;
  latest: number;
  copies: readonly FoundCopy[];
}): boolean {
  return isUntouched && copies.some((copy) => copy.number > latest);
}

/**
 * A history wrongly begun for a found copy (0.17.0 to 0.17.2 began one at the first look at a copy):
 * untouched, its only version carries the copy's marks. Such a one is kept aside, never deleted.
 */
export function isWrongCopyHistory(history: OwnHistory, number: number): boolean {
  const only = history.versions[0];
  if (!only || !isUntouchedHistory(history)) return false;
  const { name, description } = only.recipe;
  return unfrozenTexts({ name, description, number }) !== null;
}

/** A found copy read from HA: the recipe of its version, without the copy's name and note. */
export type CopyVersion = { number: number; copyPath: string; recipe: Recipe };

/**
 * The history of a main file built from its frozen copies (Fund 118): one version per copy with its
 * number and file, the main file as the newest with `number` (the highest copy + 1). Nothing is made
 * up: versions without a copy are not known, no note, no user, and when each was saved is not known
 * either (`isTimeUnknown`, Fund 119: `at` is the moment of building, only for the order). A fresh
 * object, with the main file's hash as HA handed it back.
 */
export function rebuiltHistory({
  domain,
  path,
  copies,
  main,
  at,
  fileHash,
}: Pick<OwnHistory, "domain" | "path"> & {
  copies: readonly CopyVersion[];
  main: { number: number; recipe: Recipe };
  at: string;
  fileHash: string | null;
}): OwnHistory {
  const unknown = { at, note: "", isTimeUnknown: true } as const;
  const versions: OwnVersion[] = [...copies]
    .sort((a, b) => a.number - b.number)
    .map(({ number, copyPath, recipe }) => ({ number, ...unknown, recipe, copyPath }));
  versions.push({ number: main.number, ...unknown, recipe: main.recipe });
  return { domain, path, versions, ...(fileHash ? { fileHash } : {}), isRebuilt: true };
}
