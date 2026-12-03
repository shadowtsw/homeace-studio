import { checkCircle, type GroupGraph } from "./group-circle";

function graphOf(
  members: Record<string, string[]>,
  {
    registry = {},
    unreadable = [],
  }: { registry?: Record<string, string>; unreadable?: string[] } = {},
): GroupGraph {
  return {
    members: new Map(Object.entries(members)),
    entityIdOf: (ref) => registry[ref],
    unreadable: new Set(unreadable),
  };
}

describe("checkCircle", () => {
  it("finds a group that would contain itself, with the way round", () => {
    const graph = graphOf({ "light.b": ["light.a"], "light.c": ["light.a"] });

    expect(checkCircle({ group: "light.a", members: ["light.x", "light.b"], graph })).toEqual({
      ok: false,
      reason: "circle",
      path: ["light.a", "light.b", "light.a"],
    });
  });

  it("finds it over several groups", () => {
    const graph = graphOf({ "light.b": ["light.c"], "light.c": ["light.d", "light.a"] });

    expect(checkCircle({ group: "light.a", members: ["light.b"], graph })).toMatchObject({
      path: ["light.a", "light.b", "light.c", "light.a"],
    });
  });

  it("finds the group itself and its way back by registry ID", () => {
    const registry = { "1234567890abcdef1234567890abcdef": "light.a", fedcba: "light.b" };
    const graph = graphOf({ "light.b": ["1234567890abcdef1234567890abcdef"] }, { registry });

    expect(
      checkCircle({ group: "light.a", members: ["1234567890abcdef1234567890abcdef"], graph }),
    ).toMatchObject({
      path: ["light.a", "light.a"],
    });
    expect(checkCircle({ group: "light.a", members: ["fedcba"], graph })).toMatchObject({
      path: ["light.a", "light.b", "light.a"],
    });
  });

  it("allows a diamond: two groups that share a member", () => {
    const graph = graphOf({
      "light.b": ["light.d"],
      "light.c": ["light.d"],
      "light.d": ["light.e"],
    });

    expect(checkCircle({ group: "light.a", members: ["light.b", "light.c"], graph })).toEqual({
      ok: true,
    });
  });

  it("does not get lost in a circle the group is not part of", () => {
    const graph = graphOf({ "light.b": ["light.c"], "light.c": ["light.b"] });

    expect(checkCircle({ group: "light.a", members: ["light.b"], graph })).toEqual({ ok: true });
  });

  it("cannot check a group on the way whose members it cannot read", () => {
    const graph = graphOf({ "light.b": ["light.yaml"] }, { unreadable: ["light.yaml"] });

    expect(checkCircle({ group: "light.a", members: ["light.b"], graph })).toEqual({
      ok: false,
      reason: "unreadable",
      group: "light.yaml",
    });
    // Not on the way: no matter
    expect(checkCircle({ group: "light.a", members: ["light.c"], graph })).toEqual({ ok: true });
  });

  it("skips members that are no group and registry IDs HA does not have", () => {
    const graph = graphOf({});

    expect(checkCircle({ group: "light.a", members: ["light.plain", "0000"], graph })).toEqual({
      ok: true,
    });
  });

  it("checks a rename: a group renamed to an ID that a group on its way already names", () => {
    // light.x contains light.wohnen, which still names light.neu (a member that is gone)
    const graph = graphOf({ "light.x": ["light.wohnen"], "light.wohnen": ["light.neu"] });

    expect(
      checkCircle({ group: "light.neu", members: graph.members.get("light.x") ?? [], graph }),
    ).toMatchObject({ path: ["light.neu", "light.wohnen", "light.neu"] });
  });
});
