import type { ConfigPath } from "@/types/editor";

/** A place in a list of the config: the list and the index in it. */
export type ListPlace = { listPath: ConfigPath; index: number };

/**
 * Moving a block into another list, or to another place of its own (0.17.0, Fund 14): `to.index`
 * is the place in the target list as it is shown, before the block leaves its old one.
 */
export type BlockMove = { from: ListPlace; to: ListPlace };

const samePart = (a: string | number | undefined, b: string | number | undefined): boolean =>
  a !== undefined && b !== undefined && String(a) === String(b);

/** True when `path` starts with every part of `prefix`. */
export function startsWithPath({
  path,
  prefix,
}: {
  path: ConfigPath;
  prefix: ConfigPath;
}): boolean {
  return prefix.length <= path.length && prefix.every((part, index) => samePart(part, path[index]));
}

/** The block's own place, e.g. ["actions", 2, "then", 0]. */
export const blockPath = (place: ListPlace): ConfigPath => [...place.listPath, place.index];

/**
 * True when the target list lies in the moved block itself: a Wenn / Dann cannot go into its own
 * "Dann". Such a move changes nothing.
 */
export function isIntoItself({ from, to }: BlockMove): boolean {
  return startsWithPath({ path: to.listPath, prefix: blockPath(from) });
}

/**
 * Where the block lands once it has left its old place: a list behind it in the same list moves
 * up by one, and so does a place further down in its own list. Null when the move goes into the
 * block itself.
 *
 * @example
 * landingOf({ from: { listPath: ["actions"], index: 0 }, to: { listPath: ["actions", 2, "then"], index: 1 } })
 * // → { listPath: ["actions", 1, "then"], index: 1 }
 */
export function landingOf(move: BlockMove): ListPlace | null {
  if (isIntoItself(move)) return null;
  const { from, to } = move;
  const depth = from.listPath.length;

  // The same list: the places below the block move up once it is gone
  if (
    to.listPath.length === depth &&
    startsWithPath({ path: to.listPath, prefix: from.listPath })
  ) {
    return { listPath: to.listPath, index: to.index > from.index ? to.index - 1 : to.index };
  }

  // A list inside a block further down the same list: that block moves up by one
  const step = to.listPath[depth];
  const isBelowInSameList =
    startsWithPath({ path: to.listPath, prefix: from.listPath }) &&
    typeof step === "number" &&
    step > from.index;
  if (!isBelowInSameList) return { listPath: to.listPath, index: to.index };

  const listPath = [...to.listPath];
  listPath[depth] = step - 1;
  return { listPath, index: to.index };
}

/** True when the block would land where it is (dropped right before or after itself). */
export function isSamePlace(move: BlockMove): boolean {
  const landing = landingOf(move);
  return (
    landing !== null &&
    landing.index === move.from.index &&
    landing.listPath.length === move.from.listPath.length &&
    startsWithPath({ path: landing.listPath, prefix: move.from.listPath })
  );
}

/** The block's id ("actions.1.then.0") where it lands; null for a move into itself. */
export function landedId(move: BlockMove): string | null {
  const landing = landingOf(move);
  return landing ? blockPath(landing).join(".") : null;
}
