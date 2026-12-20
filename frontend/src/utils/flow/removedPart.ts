import type { ConfigPath, FlowChange } from "@/types/editor";

import { landingOf, startsWithPath, type ListPlace } from "./moveBlock";

/**
 * A part of a flow the user removed ("Löschen", 0.17.1), and where it belongs while the flow
 * changes on: "Rückgängig" puts it there. `item`: a block or an option, the last step of the path is
 * the gap it left in its list; `key`: "Sonst", the path is its key.
 */
export type RemovedPart = { kind: "item" | "key"; path: ConfigPath };

/** The part a change takes out; null for a change that takes none. */
export function removedPartOf(change: FlowChange): RemovedPart | null {
  if (change.type === "remove") {
    return { kind: "item", path: [...change.listPath, change.index] };
  }
  if (change.type === "set" && change.isBranch && change.value === undefined) {
    return { kind: "key", path: change.path };
  }
  return null;
}

/** The change that puts the part back at `path`. */
export function putBackChange({ kind, path }: RemovedPart, value: unknown): FlowChange {
  if (kind === "key") return { type: "set", path, value };
  return {
    type: "putBack",
    listPath: path.slice(0, -1),
    index: Number(path.at(-1)),
    item: value,
  };
}

/** Where a path stands in a list: its index there, and whether it goes on inside that item. */
function stepIn(
  path: ConfigPath,
  listPath: ConfigPath,
): { index: number; isInside: boolean } | null {
  if (path.length <= listPath.length || !startsWithPath({ path, prefix: listPath })) return null;
  const index = path[listPath.length];
  if (typeof index !== "number") return null;
  return { index, isInside: path.length > listPath.length + 1 };
}

function withIndex({
  path,
  listPath,
  index,
}: {
  path: ConfigPath;
  listPath: ConfigPath;
  index: number;
}): ConfigPath {
  return [...listPath, index, ...path.slice(listPath.length + 1)];
}

/** A path once the item at `place` went; null when it led into that item. A gap before it stays. */
function afterRemoval(path: ConfigPath, { listPath, index }: ListPlace): ConfigPath | null {
  const step = stepIn(path, listPath);
  if (!step || step.index < index) return path;
  if (step.index === index) return step.isInside ? null : path;
  return withIndex({ path, listPath, index: step.index - 1 });
}

/**
 * A path once an item stands at `place`. A gap right there: `isBehind` says whether it lies behind
 * the new item (two blocks removed side by side leave their gaps at one index).
 */
export function afterInsertion(
  path: ConfigPath,
  { listPath, index }: ListPlace,
  isBehind = false,
): ConfigPath {
  const step = stepIn(path, listPath);
  if (!step || step.index < index) return path;
  if (step.index === index && !step.isInside && !isBehind) return path;
  return withIndex({ path, listPath, index: step.index + 1 });
}

/** A block goes from one place to another (`to` as it is once the block left): a path inside goes along. */
function afterMove(path: ConfigPath, from: ListPlace, to: ListPlace): ConfigPath | null {
  const step = stepIn(path, from.listPath);
  if (step?.isInside && step.index === from.index) {
    return [...to.listPath, to.index, ...path.slice(from.listPath.length + 1)];
  }
  const without = afterRemoval(path, from);
  return without && afterInsertion(without, to);
}

/**
 * The part's place after one more change of the flow; null once what was around it is gone (the
 * option deleted whose step it was). `isBehind`: see `afterInsertion`.
 *
 * @example
 * followPart({
 *   part: { kind: "item", path: ["actions", 2] },
 *   change: { type: "remove", listPath: ["actions"], index: 0 },
 * }) // → { kind: "item", path: ["actions", 1] }
 */
export function followPart({
  part,
  change,
  isBehind = false,
}: {
  part: RemovedPart;
  change: FlowChange;
  isBehind?: boolean;
}): RemovedPart | null {
  const path = pathAfter({ path: part.path, change, isBehind });
  return path && { ...part, path };
}

function pathAfter({
  path,
  change,
  isBehind,
}: {
  path: ConfigPath;
  change: FlowChange;
  isBehind: boolean;
}): ConfigPath | null {
  switch (change.type) {
    case "set": {
      // A value around the place was replaced or went ("Sonst"), and the place with it
      const isAround =
        change.path.length < path.length && startsWithPath({ path, prefix: change.path });
      return isAround ? null : path;
    }
    case "remove":
      return afterRemoval(path, change);
    case "duplicate":
      return afterInsertion(path, { listPath: change.listPath, index: change.index + 1 }, true);
    case "putBack":
      return afterInsertion(path, change, isBehind);
    case "move": {
      const { listPath, from, to } = change;
      return afterMove(path, { listPath, index: from }, { listPath, index: to });
    }
    case "moveTo": {
      const landing = landingOf(change);
      return landing ? afterMove(path, change.from, landing) : path;
    }
    // A new block goes to the end of its list; switched on or off, nothing moves
    default:
      return path;
  }
}
