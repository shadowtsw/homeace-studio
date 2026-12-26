import { isOwnPath } from "./blueprint-paths";
import type { BlueprintListRow } from "./blueprints.model";
import { STAND_STILL_REASON, type UncountedFlow } from "./stand-still";

/**
 * The list of blueprints with the flows that stand still on each: a file that is gone gets a row of
 * its own; an installed one names them among its users. HA counts a flow it could not load as a user
 * itself only since 2026 (not on 2025.8, measured 2026-12-20); they need the file all the same. The
 * same for flows disabled in HA (0.17.3, Fund 85 b), which HA never counts.
 */
export function withStandStill(
  rows: readonly BlueprintListRow[],
  standStill: readonly UncountedFlow[],
): BlueprintListRow[] {
  const installed = rows.map((row) => {
    const still = standStill
      .filter((item) => item.reason !== STAND_STILL_REASON.missing)
      .filter((item) => item.domain === row.domain && item.path === row.path)
      .map((item) => item.entityId);
    return { ...row, users: [...new Set([...row.users, ...still])] };
  });
  return [...installed, ...missingRows(standStill)];
}

/** One row per missing file, with the flows that still name it (sorted like the list). */
function missingRows(standStill: readonly UncountedFlow[]): BlueprintListRow[] {
  const rows = new Map<string, BlueprintListRow>();
  for (const item of standStill) {
    if (item.reason !== STAND_STILL_REASON.missing) continue;
    const key = `${item.domain}:${item.path}`;
    const row = rows.get(key) ?? {
      domain: item.domain,
      path: item.path,
      name: item.blueprintName,
      description: "",
      author: "",
      sourceUrl: "",
      inputCount: 0,
      isOwn: isOwnPath(item.path),
      error: null,
      users: [],
      isMissing: true,
    };
    row.users.push(item.entityId);
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}
