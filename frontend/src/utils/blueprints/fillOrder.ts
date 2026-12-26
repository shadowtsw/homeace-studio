import { CATEGORY_SEPARATOR, NAV_MODE } from "@/constants/entries";

import type { FillRow } from "./fillCandidates";

/**
 * The order of a long fill list, from the inside out (0.17.1, Fund 53): it starts where the new or
 * finished automation is and moves away from there, by the view of the navigation.
 */

/** Where the automation is: the area and the folder of the card "Ort", or of the finished entry. */
export type FillHome = { areaId: string | null; folder: string | null };

/** The view of the navigation (`layout.navMode`). */
export type FillView = (typeof NAV_MODE)[keyof typeof NAV_MODE];

export type FillGroup = {
  /** Stable key for folding: the folder path, or the area of things without a folder. */
  key: string;
  /** The folder of the things; null for things in no folder, or when the view is "Bereiche". */
  folder: string | null;
  areaId: string | null;
  /** The view is "Ordner" and the group holds things in no folder: it names the area. */
  isWithoutFolder: boolean;
  rows: FillRow[];
  /** How many things the group holds before the list was cut. */
  total: number;
};

type Ranked = FillGroup & { rank: [number, number, string] };

/** The folder and everything above it, nearest first: "A/B/C" → ["A/B/C", "A/B", "A"]. */
function chainOf(folder: string | null): string[] {
  if (!folder) return [];
  const parts = folder.split(CATEGORY_SEPARATOR);

  return parts.map((_, index) => parts.slice(0, parts.length - index).join(CATEGORY_SEPARATOR));
}

/**
 * Where a folder stands: the own folder and what lies below it first, then (one level up) what lies
 * directly there and the neighbours below it, then the next level, and so on; the rest by name.
 */
function folderRank(folder: string, chain: readonly string[]): Ranked["rank"] {
  const level = chain.findIndex((above) => folder === above || folder.startsWith(`${above}/`));
  const stage = level === -1 ? chain.length : level;
  const isOwn = level !== -1 && folder === chain[level];

  return [stage + 1, isOwn ? 0 : 1, folder];
}

/**
 * The folder a row stands in. A device with entities in several folders stands in the one nearest
 * to the own place (the own folder, then one level up, …); without such a folder in the deepest.
 */
function folderOf(row: FillRow, chain: readonly string[]): string | null {
  const near = (row.folders ?? [])
    .filter((folder) => chain.some((above) => folder === above || folder.startsWith(`${above}/`)))
    .map((folder) => ({ folder, rank: folderRank(folder, chain) }))
    .sort(
      (a, b) =>
        a.rank[0] - b.rank[0] ||
        a.rank[1] - b.rank[1] ||
        b.folder.split("/").length - a.folder.split("/").length ||
        a.folder.localeCompare(b.folder),
    )[0];

  return near?.folder ?? row.folder;
}

/**
 * Orders rows into groups.
 *
 * - "Ordner": the own folder, its subfolders, things without folder of the own area, then one level up
 *   (what lies directly there, then the neighbour folders), the next level, the other folders by
 *   name, last things without folder by area ("Ohne Bereich" at the end).
 * - "Bereiche": the own area, the other areas by name, "Ohne Bereich" last.
 *
 * Inside a group the rows keep their order (scripts and scenes first, value helpers first).
 *
 * @example orderFillRows({ rows, view: "folders", home: { areaId: "kitchen", folder: "House/Terrace" }, nameOf })
 */
export function orderFillRows({
  rows,
  view,
  home,
  nameOf,
}: {
  rows: readonly FillRow[];
  view: FillView;
  home: FillHome;
  nameOf: (areaId: string) => string;
}): FillGroup[] {
  const chain = chainOf(home.folder);
  const isFolders = view === NAV_MODE.folders;
  const groups = new Map<string, Ranked>();

  for (const row of rows) {
    const folder = isFolders ? folderOf(row, chain) : null;
    const key = folder ?? `\u0000${row.areaId ?? ""}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key: folder ?? `area:${row.areaId ?? ""}`,
        folder,
        areaId: folder ? null : row.areaId,
        isWithoutFolder: isFolders && folder === null,
        rows: [],
        total: 0,
        rank: folder ? folderRank(folder, chain) : areaRank({ row, home, isFolders, nameOf }),
      });
    }
    const group = groups.get(key);
    group?.rows.push(row);
    if (group) group.total += 1;
  }

  return [...groups.values()]
    .sort(
      (a, b) =>
        a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2].localeCompare(b.rank[2]),
    )
    .map(({ rank: _rank, ...group }) => group);
}

/** Where things without a folder (or, in "Bereiche", an area) stand. */
function areaRank({
  row,
  home,
  isFolders,
  nameOf,
}: {
  row: FillRow;
  home: FillHome;
  isFolders: boolean;
  nameOf: (areaId: string) => string;
}): Ranked["rank"] {
  const isOwn = row.areaId !== null && row.areaId === home.areaId;
  // "Ordner": after the own folder and what lies below it (stage 1), before one level up (stage 2)
  const ownFolderStage = home.folder ? 1.5 : 0.5;
  const ownStage = isFolders ? ownFolderStage : 0;
  const otherStage = isFolders ? 1000 : 1;

  if (isOwn) return [ownStage, 0, ""];
  if (row.areaId === null) return [otherStage + 1, 0, ""];

  return [otherStage, 0, nameOf(row.areaId)];
}

/** The first `limit` rows over all groups, in order: sorted first, then cut (the own place never falls away). */
export function limitGroups(groups: readonly FillGroup[], limit: number): FillGroup[] {
  let left = limit;
  const out: FillGroup[] = [];

  for (const group of groups) {
    if (left <= 0) break;
    out.push({ ...group, rows: group.rows.slice(0, left) });
    left -= group.rows.length;
  }

  return out;
}

/** The home to start from: the own one, unless the navigation points at a folder that does not hold it. */
export function startingHome({
  home,
  folder,
}: {
  home: FillHome;
  /** The folder the navigation points at; undefined when it points at no folder. */
  folder: string | null | undefined;
}): FillHome {
  if (folder === undefined || folder === null) return home;
  const isInside = home.folder === folder || (home.folder?.startsWith(`${folder}/`) ?? false);

  return isInside ? home : { ...home, folder };
}
