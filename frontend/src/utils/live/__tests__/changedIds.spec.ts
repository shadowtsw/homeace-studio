import { describe, expect, it } from "vitest";

import { readChangedIds } from "../changedIds";

describe("readChangedIds", () => {
  it("names the entities, each once", () => {
    expect(readChangedIds({ ids: ["light.a", "light.b", "light.a"] })).toEqual([
      "light.a",
      "light.b",
    ]);
  });

  it.each([
    { why: "an older server", ids: undefined },
    { why: "anything", ids: null },
    { why: "nothing named", ids: [] },
    { why: "no list", ids: "light.a" },
    { why: "one that is no entity ID", ids: ["light.a", "<img>"] },
    { why: "one that is no text", ids: ["light.a", { a: 1 }] },
    { why: "one far too long", ids: ["light." + "a".repeat(300)] },
    {
      why: "more than the server ever names",
      ids: Array.from({ length: 51 }, (_, i) => `a.b${i}`),
    },
  ])("anything may have changed: $why", ({ ids }) => {
    expect(readChangedIds({ ids })).toBeNull();
  });
});
