import { ENTRY_KIND_ICON } from "@/constants/entries";
import type { BlueprintListRow, BlueprintRef } from "@/services/blueprintsService";
import type { OlderUser } from "@/types/versionMark";

/** The groups of the blueprint list, in this order (dummy version 36). */
export const BLUEPRINT_GROUP = {
  /** HA cannot load the file, or it is missing. */
  broken: "broken",
  /** Made in HomeAce (`homeace/`). */
  own: "own",
  /** From elsewhere: a link, a file, the community. */
  imported: "imported",
  /** HA's own (`homeassistant/`). */
  homeAssistant: "homeAssistant",
} as const;
export type BlueprintGroup = (typeof BLUEPRINT_GROUP)[keyof typeof BLUEPRINT_GROUP];

export const BLUEPRINT_GROUPS: readonly BlueprintGroup[] = [
  BLUEPRINT_GROUP.broken,
  BLUEPRINT_GROUP.own,
  BLUEPRINT_GROUP.imported,
  BLUEPRINT_GROUP.homeAssistant,
];

/** HA puts its own blueprints into this folder. */
const HOME_ASSISTANT_FOLDER = "homeassistant/";

/** One key per blueprint: the same path may exist for automations and scripts. */
export function blueprintKey({ domain, path }: BlueprintRef): string {
  return `${domain}:${path}`;
}

export function isSameBlueprint(a: BlueprintRef | null, b: BlueprintRef | null): boolean {
  return a !== null && b !== null && a.domain === b.domain && a.path === b.path;
}

/** HA cannot use it: the file is missing or cannot be loaded ("Nicht nutzbar"). */
export function isUnusable(row: Pick<BlueprintListRow, "error" | "isMissing">): boolean {
  return row.error !== null || row.isMissing === true;
}

/** A file HomeAce can delete: one HA lists (a missing file has none to delete). */
export function canDeleteBlueprint(row: Pick<BlueprintListRow, "isMissing">): boolean {
  return row.isMissing !== true;
}

/**
 * How many automations or scripts keep a blueprint from being deleted (R36-12). The row of an own
 * blueprint holds the users of its frozen copies too (`foldCopies`), and those go along.
 */
export function blockingUsers(row: Pick<BlueprintListRow, "users">): number {
  return row.users.length;
}

/** How many flows stand still on a missing frozen copy of this blueprint (review 16.12., 18). */
export function standingStill(rows: readonly BlueprintListRow[], row: BlueprintListRow): number {
  return rows
    .filter((item) => item.domain === row.domain && item.copyOf === row.path)
    .reduce((sum, item) => sum + item.users.length, 0);
}

/** The row's icon: what it makes, or why HA cannot load it. */
export function blueprintIconOf(
  row: Pick<BlueprintListRow, "domain" | "error" | "isMissing">,
): string {
  if (row.isMissing) return "mdi-link-variant-off";
  return row.error !== null ? "mdi-alert-circle-outline" : ENTRY_KIND_ICON[row.domain];
}

export function groupOf(row: BlueprintListRow): BlueprintGroup {
  if (isUnusable(row)) return BLUEPRINT_GROUP.broken;
  if (row.isOwn) return BLUEPRINT_GROUP.own;
  if (row.path.startsWith(HOME_ASSISTANT_FOLDER)) return BLUEPRINT_GROUP.homeAssistant;
  return BLUEPRINT_GROUP.imported;
}

export type BlueprintListGroup = { group: BlueprintGroup; rows: BlueprintListRow[] };

/** The rows by group, groups without rows left out, each group by name. */
export function groupRows({
  rows,
  locale,
}: {
  rows: readonly BlueprintListRow[];
  locale: string;
}): BlueprintListGroup[] {
  return BLUEPRINT_GROUPS.map((group) => ({
    group,
    rows: rows
      .filter((row) => groupOf(row) === group)
      .sort((a, b) => a.name.localeCompare(b.name, locale) || a.path.localeCompare(b.path)),
  })).filter((item) => item.rows.length > 0);
}

/**
 * A text from outside named like an own blueprint of the same kind (review finding R36-13): it is
 * saved under "Importiert" next to it, so "Blueprint holen" says so before saving. Case and spaces
 * around the name do not count, like a person reading the list.
 */
export function hasOwnNamed(
  rows: readonly Pick<BlueprintListRow, "domain" | "name" | "isOwn">[],
  { domain, name }: { domain: string; name: string },
): boolean {
  const wanted = name.trim().toLocaleLowerCase();
  return rows.some(
    (row) => row.isOwn && row.domain === domain && row.name.trim().toLocaleLowerCase() === wanted,
  );
}

/** The host of a source address ("community.home-assistant.io"); "" when it has none. */
export function sourceHost(sourceUrl: string): string {
  try {
    return sourceUrl ? new URL(sourceUrl).host : "";
  } catch {
    return "";
  }
}

/**
 * "Blueprint daraus machen" (0.17 scene B): automations and scripts HA knows that are not made
 * from a blueprint themselves.
 */
export function canMakeBlueprintOf(
  entry: { domain: string; isInRegistry: boolean },
  blueprint: unknown,
): boolean {
  return (
    (entry.domain === "automation" || entry.domain === "script") && entry.isInRegistry && !blueprint
  );
}

/** A frozen copy of an own blueprint: it holds an older version of another main file. */
export function isFrozenCopy(row: Pick<BlueprintListRow, "path" | "version">): boolean {
  return row.version !== undefined && row.version.mainPath !== row.path;
}

/**
 * The list as it shows (dummy version 73, E3 d): a frozen copy has no row of its own; its users count
 * for its blueprint, in `older` with the version each runs on (and `isForeign` on another app's copy,
 * Fund 118). A copy whose main file is gone keeps its row.
 */
export function foldCopies(rows: readonly BlueprintListRow[]): BlueprintListRow[] {
  const mains = new Map(
    rows.filter((row) => !isFrozenCopy(row)).map((row) => [blueprintKey(row), row]),
  );
  const older = new Map<string, OlderUser[]>();
  const folded = new Set<BlueprintListRow>();
  for (const row of rows) {
    if (!row.version || !isFrozenCopy(row)) continue;
    const key = blueprintKey({ domain: row.domain, path: row.version.mainPath });
    if (!mains.has(key)) continue;
    const { number, isForeign } = row.version;
    older.set(key, [
      ...(older.get(key) ?? []),
      ...row.users.map((entityId) => ({ entityId, number, ...(isForeign ? { isForeign } : {}) })),
    ]);
    folded.add(row);
  }
  return rows
    .filter((row) => !folded.has(row))
    .map((row) => {
      const more = older.get(blueprintKey(row));
      return more
        ? { ...row, users: [...row.users, ...more.map((u) => u.entityId)], older: more }
        : row;
    });
}
