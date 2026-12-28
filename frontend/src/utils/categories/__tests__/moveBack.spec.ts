import { describe, expect, it } from "vitest";

import { byFolder } from "../moveBack";

describe("byFolder", () => {
  it("groups the rows by the folder they came from, each with HA's own ID", () => {
    const groups = byFolder([
      { entityId: "automation.a", registryId: "r-a", categoryPath: "Licht" },
      { entityId: "automation.b", categoryPath: null },
      { entityId: "automation.c", categoryPath: "Licht" },
      { entityId: "automation.d", categoryPath: "Heizung/Bad" },
    ]);

    expect([...groups.keys()]).toEqual(["Licht", null, "Heizung/Bad"]);
    expect(groups.get("Licht")).toEqual([
      { entityId: "automation.a", registryId: "r-a" },
      { entityId: "automation.c" },
    ]);
    expect(groups.get(null)).toEqual([{ entityId: "automation.b" }]);
    expect(groups.get("Heizung/Bad")).toEqual([{ entityId: "automation.d" }]);
  });

  it("keeps a row without a folder apart from a folder", () => {
    const groups = byFolder([
      { entityId: "script.a", categoryPath: null },
      { entityId: "script.b", categoryPath: "" },
    ]);
    expect(groups.size).toBe(2);
  });

  it("gives nothing for nothing", () => {
    expect(byFolder([]).size).toBe(0);
  });
});
