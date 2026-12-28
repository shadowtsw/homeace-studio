import { describe, expect, it } from "vitest";

import { readRenames } from "../renamedIds";

describe("readRenames", () => {
  it("reads which ID became which, and nothing else of it", () => {
    expect(readRenames([{ from: "light.a", to: "light.b", more: 1 }])).toEqual([
      { from: "light.a", to: "light.b" },
    ]);
  });

  it.each([
    undefined,
    null,
    "light.a",
    [null, 7, "light.a"],
    [{ from: "light.a" }],
    [{ from: "light.a", to: "<img>" }],
    [{ from: "light.a", to: "light.a" }],
  ])("nothing from %j", (value) => {
    expect(readRenames(value)).toEqual([]);
  });

  it("no more than the server ever sends", () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ from: `a.a${i}`, to: `a.b${i}` }));
    expect(readRenames(many)).toHaveLength(200);
  });
});
