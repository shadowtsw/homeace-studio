import type { ThingRef } from "@/utils/entries/listChanges";

/** One row back to where it lay before a move (0.17.0, Demo-Fund 4: "Rückgängig"). */
export type MoveBack = ThingRef & { categoryPath: string | null };

/**
 * The way back, grouped by folder (null: "Ohne Kategorie"), in the order the rows came: each group
 * is one run with its own counter, and every row goes back to its own folder, never all into one.
 */
export function byFolder(back: readonly MoveBack[]): Map<string | null, ThingRef[]> {
  const groups = new Map<string | null, ThingRef[]>();
  for (const { categoryPath, ...ref } of back) {
    groups.set(categoryPath, [...(groups.get(categoryPath) ?? []), ref]);
  }
  return groups;
}
