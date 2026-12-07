import { blueprintPathOf, nameOfPath, STAND_STILL_REASON, standStillOf } from "./stand-still";

describe("standStillOf", () => {
  const lists = {
    automation: {
      "demo/fine.yaml": { metadata: { name: "Fine" } },
      "demo/broken.yaml": { error: "Failed to load blueprint" },
    },
    script: {},
  };

  it("names a missing file, a broken file and a fine blueprint that asks for more", () => {
    const flows = [
      { entityId: "automation.a", domain: "automation" as const, path: "gone/washer.yaml" },
      { entityId: "automation.b", domain: "automation" as const, path: "demo/broken.yaml" },
      { entityId: "automation.c", domain: "automation" as const, path: "demo/fine.yaml" },
      { entityId: "script.d", domain: "script" as const, path: "demo/fine.yaml" },
    ];

    expect(standStillOf({ flows, lists }).map((item) => item.reason)).toEqual([
      STAND_STILL_REASON.missing,
      STAND_STILL_REASON.broken,
      STAND_STILL_REASON.needsInput,
      STAND_STILL_REASON.missing,
    ]);
  });

  it("names the blueprint, or its file when HA has no name for it", () => {
    const flows = [
      { entityId: "automation.a", domain: "automation" as const, path: "demo/fine.yaml" },
      { entityId: "automation.b", domain: "automation" as const, path: "gone/washer_done.yaml" },
    ];

    expect(standStillOf({ flows, lists }).map((item) => item.blueprintName)).toEqual([
      "Fine",
      "washer_done",
    ]);
  });

  it("does not take inherited keys for a blueprint", () => {
    const flows = [{ entityId: "automation.a", domain: "automation" as const, path: "toString" }];

    expect(standStillOf({ flows, lists })[0].reason).toBe(STAND_STILL_REASON.missing);
  });
});

describe("blueprintPathOf", () => {
  it("reads the path of use_blueprint", () => {
    expect(blueprintPathOf({ use_blueprint: { path: "x/y.yaml", input: {} } })).toBe("x/y.yaml");
  });

  it("is null for any other flow or an odd value", () => {
    expect(blueprintPathOf({ triggers: [] })).toBeNull();
    expect(blueprintPathOf({ use_blueprint: "x/y.yaml" })).toBeNull();
    expect(blueprintPathOf({ use_blueprint: { path: "" } })).toBeNull();
    expect(blueprintPathOf(null)).toBeNull();
  });
});

describe("nameOfPath", () => {
  it("keeps the file name without folder and extension", () => {
    expect(nameOfPath("community/washer_done.yaml")).toBe("washer_done");
    expect(nameOfPath("light.YML")).toBe("light");
  });
});
