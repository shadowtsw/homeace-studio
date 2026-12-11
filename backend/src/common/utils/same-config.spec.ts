import { sameConfig } from "./same-config";

describe("sameConfig", () => {
  it("ignores the order of keys, not the order of lists", () => {
    expect(sameConfig({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameConfig({ list: [1, 2] }, { list: [2, 1] })).toBe(false);
    expect(sameConfig({ a: 1 }, { a: "1" })).toBe(false);
  });
});
