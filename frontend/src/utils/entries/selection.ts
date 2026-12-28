import type { ListChanges, Listed } from "./listChanges";

export type RangeBetweenOptions = {
  order: readonly string[];
  anchor: string | null;
  target: string;
};

/**
 * The IDs from `anchor` to `target` in list order, both included, for shift-click.
 * Falls back to just `target` when the anchor is not in the list (anymore).
 *
 * @example
 * rangeBetween({ order: ["a", "b", "c", "d"], anchor: "d", target: "b" }) // ["b", "c", "d"]
 */
export function rangeBetween({ order, anchor, target }: RangeBetweenOptions): string[] {
  const from = anchor === null ? -1 : order.indexOf(anchor);
  const to = order.indexOf(target);

  if (from === -1 || to === -1) return [target];

  return order.slice(Math.min(from, to), Math.max(from, to) + 1);
}

/**
 * The same things after a fresh list: under their new entity IDs, without the ones that are gone.
 * All at once, as an ID may be handed on from one of them to the next. Returns the same set when none
 * of them changed.
 *
 * @example
 * followedIds(new Set(["a", "c"]), { renamed: [{ from: "a", to: "new", name: "A" }], gone: [] })
 * // Set { "c", "new" }
 */
export function followedIds(
  ids: ReadonlySet<string>,
  { renamed, gone }: ListChanges<Listed>,
): ReadonlySet<string> {
  const moved = renamed.filter(({ from }) => ids.has(from));
  const left = [...moved.map(({ from }) => from), ...gone.map(({ entityId }) => entityId)];
  if (!left.some((id) => ids.has(id))) return ids;

  const next = new Set(ids);
  for (const id of left) next.delete(id);
  for (const { to } of moved) next.add(to);
  return next;
}
