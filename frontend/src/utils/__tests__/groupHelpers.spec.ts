import { describe, expect, it } from "vitest";

import {
  circleWayNames,
  defaultGroupSettings,
  groupKindOf,
  groupMisfit,
  movedMember,
  newGroupProblem,
  sameGroupSettings,
  withKindFields,
} from "@/utils/groupHelpers";

describe("groupKindOf", () => {
  it("finds the kind a domain can join, as HA's form allows it", () => {
    expect(groupKindOf("light")).toBe("light");
    expect(groupKindOf("input_button")).toBe("button");
    expect(groupKindOf("input_number")).toBe("sensor");
    expect(groupKindOf("number")).toBe("sensor");
  });

  it("has no kind for what HA groups not", () => {
    expect(groupKindOf("person")).toBeNull();
    expect(groupKindOf("input_boolean")).toBeNull();
  });
});

describe("groupMisfit", () => {
  const lights = { kind: "light" as const, members: ["light.hall"], selfId: "light.ground" };

  it("lets a fitting entity in", () => {
    expect(groupMisfit({ ...lights, entityId: "light.kitchen" })).toBeNull();
  });

  it("names why an entity cannot join", () => {
    expect(groupMisfit({ ...lights, entityId: "light.ground" })).toBe("self");
    expect(groupMisfit({ ...lights, entityId: "person.tim" })).toBe("noGroup");
    expect(groupMisfit({ ...lights, entityId: "switch.fan" })).toBe("otherKind");
    expect(groupMisfit({ ...lights, entityId: "light.hall" })).toBe("already");
  });

  it("takes any groupable entity while a new group has no kind", () => {
    expect(
      groupMisfit({ entityId: "sensor.temp", kind: null, members: [], selfId: null }),
    ).toBeNull();
  });
});

describe("kind fields", () => {
  it("gives each kind only its own fields", () => {
    expect(defaultGroupSettings(null)).toEqual({ members: [], hideMembers: false });
    expect(defaultGroupSettings("light")).toEqual({ members: [], hideMembers: false, all: false });
    expect(defaultGroupSettings("sensor")).toEqual({
      members: [],
      hideMembers: false,
      ignoreNonNumeric: false,
    });
    expect(defaultGroupSettings("cover")).toEqual({ members: [], hideMembers: false });
  });

  it("drops the fields of another kind and keeps the shared ones", () => {
    const sensor = { members: ["sensor.a"], hideMembers: true, type: "mean" as const };

    expect(withKindFields({ settings: sensor, kind: "light" })).toEqual({
      members: ["sensor.a"],
      hideMembers: true,
      all: false,
    });
    expect(withKindFields({ settings: sensor, kind: "sensor" })).toEqual({
      ...sensor,
      ignoreNonNumeric: false,
    });
  });
});

describe("movedMember", () => {
  it("swaps with the neighbour and stays put at the ends", () => {
    const members = ["a", "b", "c"];

    expect(movedMember({ members, index: 1, step: -1 })).toEqual(["b", "a", "c"]);
    expect(movedMember({ members, index: 1, step: 1 })).toEqual(["a", "c", "b"]);
    expect(movedMember({ members, index: 0, step: -1 })).toEqual(members);
    expect(movedMember({ members, index: 2, step: 1 })).toEqual(members);
  });
});

describe("newGroupProblem", () => {
  const settings = { members: [], hideMembers: false };

  it("asks for a name, a kind and a sensor's type, in that order", () => {
    expect(newGroupProblem({ name: " ", kind: "light", settings })).toBe("name");
    expect(newGroupProblem({ name: "Lights", kind: null, settings })).toBe("kind");
    expect(newGroupProblem({ name: "Temp", kind: "sensor", settings })).toBe("type");
    expect(
      newGroupProblem({ name: "Temp", kind: "sensor", settings: { ...settings, type: "max" } }),
    ).toBeNull();
  });
});

describe("circleWayNames", () => {
  it("shows names where known and the entity ID otherwise", () => {
    const names: Record<string, string> = { "light.all": "Whole house", "light.ground": "Ground" };

    expect(
      circleWayNames({
        path: "light.all → light.ground → light.all",
        nameOf: (entityId) => names[entityId] ?? null,
      }),
    ).toEqual(["Whole house", "Ground", "Whole house"]);
    expect(circleWayNames({ path: "light.x → light.x", nameOf: () => null })).toEqual([
      "light.x",
      "light.x",
    ]);
  });
});

describe("sameGroupSettings", () => {
  it("ignores the order of keys and missing fields, not the order of members", () => {
    const first = { members: ["a", "b"], hideMembers: false, all: true };

    expect(sameGroupSettings(first, { all: true, hideMembers: false, members: ["a", "b"] })).toBe(
      true,
    );
    expect(sameGroupSettings(first, { ...first, type: undefined })).toBe(true);
    expect(sameGroupSettings(first, { ...first, members: ["b", "a"] })).toBe(false);
  });
});
