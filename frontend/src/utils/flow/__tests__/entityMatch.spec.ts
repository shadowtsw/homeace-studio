import { describe, expect, it } from "vitest";

import { toggleEntity } from "../entityMatch";

describe("toggleEntity", () => {
  it("adds and removes an entity like any list", () => {
    expect(toggleEntity({ items: ["light.a"], item: "light.b" })).toEqual(["light.a", "light.b"]);
    expect(toggleEntity({ items: ["light.a", "light.b"], item: "light.a" })).toEqual(["light.b"]);
  });

  it("lets a lamp take the place of `all`, which HA reads only on its own", () => {
    expect(toggleEntity({ items: ["all"], item: "light.x" })).toEqual(["light.x"]);
    expect(toggleEntity({ items: ["NONE"], item: "light.x" })).toEqual(["light.x"]);
  });

  it("unticks `all` again like any ticked row", () => {
    expect(toggleEntity({ items: ["all"], item: "all" })).toEqual([]);
  });
});
