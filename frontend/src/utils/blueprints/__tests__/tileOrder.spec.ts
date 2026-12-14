import { describe, expect, it } from "vitest";

import { moveByOne, moveToIndex, placeAt, type TileBox } from "../tileOrder";

/** Three tiles of 200 x 60 in a row, 8 apart. */
const row: TileBox[] = [0, 1, 2].map((index) => ({
  left: index * 208,
  top: 100,
  right: index * 208 + 200,
  bottom: 160,
}));

/** Three tiles stacked in one column. */
const column: TileBox[] = [0, 1, 2].map((index) => ({
  left: 0,
  top: index * 68,
  right: 200,
  bottom: index * 68 + 60,
}));

describe("placeAt", () => {
  it("in a row: left of a middle puts it before, right of it after", () => {
    expect(placeAt({ boxes: row, x: 220, y: 120 })?.at).toBe(1);
    expect(placeAt({ boxes: row, x: 390, y: 120 })?.at).toBe(2);
    expect(placeAt({ boxes: row, x: 600, y: 120 })?.at).toBe(3);
  });

  it("in a row: the line is a vertical bar in the gap, as tall as the tiles", () => {
    expect(placeAt({ boxes: row, x: 395, y: 120 })?.line).toEqual({
      left: 411,
      top: 100,
      width: 3,
      height: 60,
    });
  });

  it("at the ends of a row the line stands beside the first and last tile", () => {
    expect(placeAt({ boxes: row, x: 5, y: 120 })).toMatchObject({ at: 0, line: { left: -5 } });
    expect(placeAt({ boxes: row, x: 610, y: 120 })).toMatchObject({ at: 3, line: { left: 619 } });
  });

  it("in a column: upper half before, lower half after; the line is a horizontal bar", () => {
    expect(placeAt({ boxes: column, x: 50, y: 75 })?.at).toBe(1);
    expect(placeAt({ boxes: column, x: 50, y: 120 })?.at).toBe(2);
    expect(placeAt({ boxes: column, x: 50, y: 75 })?.line).toEqual({
      left: 0,
      top: 63,
      width: 200,
      height: 3,
    });
  });

  it("takes the tile nearest to the pointer when it is not over one", () => {
    expect(placeAt({ boxes: column, x: 50, y: 400 })?.at).toBe(3);
    expect(placeAt({ boxes: [], x: 0, y: 0 })).toBeNull();
  });
});

describe("moveToIndex", () => {
  const keys = ["a", "b", "c", "d"];

  it("puts the tile before the one now at that index, or after the last", () => {
    expect(moveToIndex({ keys, key: "a", at: 3 })).toEqual({
      key: "a",
      target: "d",
      side: "before",
    });
    expect(moveToIndex({ keys, key: "a", at: 4 })).toEqual({
      key: "a",
      target: "d",
      side: "after",
    });
    expect(moveToIndex({ keys, key: "d", at: 0 })).toEqual({
      key: "d",
      target: "a",
      side: "before",
    });
  });

  it("is null right before or after itself", () => {
    expect(moveToIndex({ keys, key: "b", at: 1 })).toBeNull();
    expect(moveToIndex({ keys, key: "b", at: 2 })).toBeNull();
    expect(moveToIndex({ keys, key: "x", at: 2 })).toBeNull();
  });
});

describe("moveByOne", () => {
  const keys = ["a", "b", "c"];

  it("goes one forward or back, and not past the ends", () => {
    expect(moveByOne({ keys, key: "b", direction: -1 })).toEqual({
      key: "b",
      target: "a",
      side: "before",
    });
    expect(moveByOne({ keys, key: "b", direction: 1 })).toEqual({
      key: "b",
      target: "c",
      side: "after",
    });
    expect(moveByOne({ keys, key: "a", direction: -1 })).toBeNull();
    expect(moveByOne({ keys, key: "c", direction: 1 })).toBeNull();
  });
});
