import type { BlueprintListRow, BlueprintRef } from "@/services/blueprintsService";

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
  return (entry.domain === "automation" || entry.domain === "script") && entry.isInRegistry && !blueprint;
}
