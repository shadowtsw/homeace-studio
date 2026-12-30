/** Line and column (from 1) of a position in the text. */
export function lineOf(
  text: string,
  position: number | undefined,
): Record<string, number> | undefined {
  if (position === undefined || position < 0) return undefined;
  const before = text.slice(0, position);
  const line = (before.match(/\n/g)?.length ?? 0) + 1;
  const column = position - before.lastIndexOf("\n");
  return { line, column };
}
