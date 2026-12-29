/** Maps and sets keep the order things came in. */
export function dropOldest(
  kept: { size: number; keys: () => Iterable<string>; delete: (key: string) => boolean },
  max: number,
): void {
  for (const oldest of kept.keys()) {
    if (kept.size <= max) return;
    kept.delete(oldest);
  }
}
