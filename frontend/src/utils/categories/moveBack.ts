/** One row back to where it lay before a move (0.17.0, Demo-Fund 4: "Rückgängig"). */
export type MoveBack = { entityId: string; categoryPath: string | null };

/**
 * The way back, grouped by folder (null: "Ohne Kategorie"), in the order the rows came: each group
 * is one run with its own counter, and every row goes back to its own folder, never all into one.
 */
export function byFolder(back: readonly MoveBack[]): Map<string | null, string[]> {
  const groups = new Map<string | null, string[]>();
  for (const { entityId, categoryPath } of back) {
    groups.set(categoryPath, [...(groups.get(categoryPath) ?? []), entityId]);
  }
  return groups;
}
