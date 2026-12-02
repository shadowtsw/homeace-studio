import { GROUP_KINDS, isGroupKind, offeredKinds } from "./group-kinds";

describe("group kinds", () => {
  it("offers what HA's menu has and HomeAce Studio knows, in HA's order", () => {
    const menu = ["sensor", "light", "new_kind", "valve", 3];

    expect(offeredKinds(menu)).toEqual(["sensor", "light", "valve"]);
    expect(offeredKinds("light")).toEqual([]);
  });

  it("knows the 13 kinds of HA 2026.11 and 2026.12", () => {
    expect(GROUP_KINDS).toHaveLength(13);
    expect(isGroupKind("calendar")).toBe(true);
    expect(isGroupKind("climate")).toBe(false);
    expect(isGroupKind("__proto__")).toBe(false);
  });
});
