// Copied from core/blueprints/import/__tests__/variableOrder.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { changedOrder, insertVariables } from "../variableOrder";

const namesOf = (options: Parameters<typeof insertVariables>[0]): string[] =>
  Object.keys(insertVariables(options));

describe("insertVariables", () => {
  it("puts a variable below the ones that stood above it", () => {
    const names = ["a", "x", "b", "y"];
    expect(namesOf({ existing: { a: 1, b: 2 }, added: { y: 0, x: 0 }, names })).toEqual(names);
  });

  it("puts one the order does not name first", () => {
    const names = ["a", "x"];
    expect(namesOf({ existing: { a: 1 }, added: { x: 0, fresh: 0 }, names })).toEqual([
      "fresh",
      "a",
      "x",
    ]);
    expect(namesOf({ existing: { a: 1 }, added: { x: 0 } })).toEqual(["x", "a"]);
  });

  it("finds the place after variables were deleted or added", () => {
    const names = ["a", "b", "x", "c"];
    expect(namesOf({ existing: { a: 1, c: 3, later: 4 }, added: { x: 0 }, names })).toEqual([
      "a",
      "x",
      "c",
      "later",
    ]);
    expect(namesOf({ existing: { c: 3 }, added: { x: 0 }, names })).toEqual(["x", "c"]);
  });

  it("replaces a variable of the same name", () => {
    expect(insertVariables({ existing: { x: 1, a: 2 }, added: { x: 0 } })).toEqual({ x: 0, a: 2 });
  });
});

describe("changedOrder", () => {
  it("names only the lists that would change", () => {
    const body = { variables: { a: 1, x: 2 }, trigger_variables: { t: 1 } };
    const written = { variables: { x: 2, a: 1 }, trigger_variables: { t: 1 } };
    expect(changedOrder({ body, written })).toEqual({ variables: ["a", "x"] });
    expect(changedOrder({ body, written: body })).toBeUndefined();
  });
});
