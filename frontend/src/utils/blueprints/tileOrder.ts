import type { IngredientMove } from "@/core/blueprints/recipe/ownEdit";

/**
 * The order of the tiles of the recipe card (0.17.0, Fund 22): where a dragged tile would stand
 * between its neighbours, and the move that makes it so. Pure rules; the page reads the boxes of
 * the tiles and draws the line.
 */

/** A tile's box in the window's coordinates. */
export type TileBox = { left: number; top: number; right: number; bottom: number };

/** The line that shows where the tile would go, in the window's coordinates. */
export type TileLine = { left: number; top: number; width: number; height: number };

/** The line is this thick (as the line between two blocks of a flow). */
const LINE_PX = 3;
/** Beside a tile in the gap, or above and below it. */
const GAP_PX = 4;
/** Tiles whose tops differ by less than this stand in one row. */
const ROW_PX = 4;

const centre = (box: TileBox) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
const sameRow = (a: TileBox, b: TileBox): boolean => Math.abs(a.top - b.top) < ROW_PX;

/** How far the point is from the box; 0 inside it. */
function distance(box: TileBox, x: number, y: number): number {
  const dx = Math.max(box.left - x, 0, x - box.right);
  const dy = Math.max(box.top - y, 0, y - box.bottom);
  return Math.hypot(dx, dy);
}

/**
 * The place under the pointer: `at` is the index the tile would get among the group's tiles (0 to
 * the number of tiles), the line stands in the gap there. The tile nearest to the pointer decides;
 * in a row the pointer's side of its middle, in a single column its upper or lower half.
 */
export function placeAt({
  boxes,
  x,
  y,
}: {
  boxes: readonly TileBox[];
  x: number;
  y: number;
}): { at: number; line: TileLine } | null {
  if (boxes.length === 0) return null;
  let nearest = 0;
  boxes.forEach((box, index) => {
    if (distance(box, x, y) < distance(boxes[nearest] as TileBox, x, y)) nearest = index;
  });
  const box = boxes[nearest] as TileBox;
  const mid = centre(box);
  const isRow = boxes.some((other, index) => index !== nearest && sameRow(other, box));
  const isAfter = isRow ? x > mid.x : y > mid.y;
  const at = nearest + (isAfter ? 1 : 0);
  const near = boxes[isAfter ? nearest + 1 : nearest - 1];

  if (isRow) {
    const edge = isAfter ? box.right : box.left;
    const line =
      near && sameRow(near, box)
        ? (edge + (isAfter ? near.left : near.right)) / 2
        : edge + (isAfter ? GAP_PX : -GAP_PX);
    return {
      at,
      line: {
        left: Math.round(line - LINE_PX / 2),
        top: box.top,
        width: LINE_PX,
        height: box.bottom - box.top,
      },
    };
  }
  const edge = isAfter ? box.bottom : box.top;
  const line = near
    ? (edge + (isAfter ? near.top : near.bottom)) / 2
    : edge + (isAfter ? GAP_PX : -GAP_PX);
  return {
    at,
    line: {
      left: box.left,
      top: Math.round(line - LINE_PX / 2),
      width: box.right - box.left,
      height: LINE_PX,
    },
  };
}

/**
 * The move that puts `key` at index `at` of the group's keys (as `placeAt` counts: before the tile
 * now at that index); null where that changes nothing (right before or after itself).
 */
export function moveToIndex({
  keys,
  key,
  at,
}: {
  keys: readonly string[];
  key: string;
  at: number;
}): IngredientMove | null {
  const own = keys.indexOf(key);
  if (own < 0 || at === own || at === own + 1) return null;
  if (at >= keys.length) return { key, target: keys[keys.length - 1] as string, side: "after" };
  return { key, target: keys[at] as string, side: "before" };
}

/** One tile forward (-1) or back (1) in its group; null at the end of the group. */
export function moveByOne({
  keys,
  key,
  direction,
}: {
  keys: readonly string[];
  key: string;
  direction: -1 | 1;
}): IngredientMove | null {
  const own = keys.indexOf(key);
  const target = keys[own + direction];
  if (own < 0 || target === undefined) return null;
  return { key, target, side: direction < 0 ? "before" : "after" };
}
