import type { HaState } from "../ha/ha.types";
import { groupClassesOf } from "./group-classes";

/** An entity HA runs; `members` makes it list members like a group does. */
const state = (
  entityId: string,
  { deviceClass, members }: { deviceClass?: string; members?: string[] } = {},
): HaState => ({
  entity_id: entityId,
  state: "on",
  attributes: {
    ...(deviceClass ? { device_class: deviceClass } : {}),
    ...(members ? { entity_id: members } : {}),
  },
});
/** A group HA shows no members of: unavailable. */
const unavailable = (entityId: string): HaState => ({
  entity_id: entityId,
  state: "unavailable",
  attributes: {},
});
const group = (entityId: string) => ({ entity_id: entityId, platform: "group" });

const MOTION_A = state("binary_sensor.hall", { deviceClass: "motion" });
const MOTION_B = state("binary_sensor.stairs", { deviceClass: "motion" });
const PRESENCE = state("binary_sensor.presence", { deviceClass: "occupancy" });
const PLAIN = state("binary_sensor.plain");

const sorted = (classes: (string | null)[] | null | undefined) =>
  classes ? [...classes].sort((a, b) => String(a).localeCompare(String(b))) : classes;

describe("groupClassesOf", () => {
  it("a group helper of two motion sensors has the class once", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        MOTION_B,
        state("binary_sensor.motion_group", {
          members: ["binary_sensor.hall", "binary_sensor.stairs"],
        }),
      ],
      registry: [group("binary_sensor.motion_group")],
    });

    expect(classes.get("binary_sensor.motion_group")).toEqual(["motion"]);
  });

  it("mixed members give both classes, a member without a class gives null", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        PRESENCE,
        PLAIN,
        state("binary_sensor.mixed", {
          members: ["binary_sensor.hall", "binary_sensor.presence"],
        }),
        state("binary_sensor.with_plain", {
          members: ["binary_sensor.hall", "binary_sensor.plain"],
        }),
      ],
      registry: [group("binary_sensor.mixed"), group("binary_sensor.with_plain")],
    });

    expect(sorted(classes.get("binary_sensor.mixed"))).toEqual(["motion", "occupancy"]);
    expect(sorted(classes.get("binary_sensor.with_plain"))).toEqual(["motion", null]);
  });

  it("a member HA does not run is left out; with none left the list is empty", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        state("binary_sensor.one_gone", {
          members: ["binary_sensor.hall", "binary_sensor.deleted"],
        }),
        state("binary_sensor.all_gone", { members: ["binary_sensor.deleted"] }),
        state("binary_sensor.empty", { members: [] }),
      ],
      registry: [
        group("binary_sensor.one_gone"),
        group("binary_sensor.all_gone"),
        group("binary_sensor.empty"),
      ],
    });

    expect(classes.get("binary_sensor.one_gone")).toEqual(["motion"]);
    expect(classes.get("binary_sensor.all_gone")).toEqual([]);
    expect(classes.get("binary_sensor.empty")).toEqual([]);
  });

  it("a group inside without a class counts with its members", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        PRESENCE,
        state("binary_sensor.inner", { members: ["binary_sensor.presence"] }),
        state("binary_sensor.outer", { members: ["binary_sensor.hall", "binary_sensor.inner"] }),
      ],
      registry: [group("binary_sensor.inner"), group("binary_sensor.outer")],
    });

    expect(sorted(classes.get("binary_sensor.outer"))).toEqual(["motion", "occupancy"]);
    expect(classes.get("binary_sensor.inner")).toEqual(["occupancy"]);
  });

  it("a group inside with a class of its own counts with that class alone", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        PRESENCE,
        state("binary_sensor.inner", {
          deviceClass: "motion",
          members: ["binary_sensor.presence"],
        }),
        state("binary_sensor.outer", { members: ["binary_sensor.hall", "binary_sensor.inner"] }),
      ],
      registry: [group("binary_sensor.inner"), group("binary_sensor.outer")],
    });

    expect(classes.get("binary_sensor.outer")).toEqual(["motion"]);
  });

  it("a circle of groups ends and gives the classes of the plain members", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        PRESENCE,
        state("binary_sensor.a", { members: ["binary_sensor.hall", "binary_sensor.b"] }),
        state("binary_sensor.b", { members: ["binary_sensor.presence", "binary_sensor.a"] }),
        state("binary_sensor.only_itself", { members: ["binary_sensor.only_other"] }),
        state("binary_sensor.only_other", { members: ["binary_sensor.only_itself"] }),
      ],
      registry: [
        group("binary_sensor.a"),
        group("binary_sensor.b"),
        group("binary_sensor.only_itself"),
        group("binary_sensor.only_other"),
      ],
    });

    expect(sorted(classes.get("binary_sensor.a"))).toEqual(["motion", "occupancy"]);
    expect(sorted(classes.get("binary_sensor.b"))).toEqual(["motion", "occupancy"]);
    expect(classes.get("binary_sensor.only_itself")).toEqual([]);
  });

  it("a member reached on two ways counts once", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        state("binary_sensor.inner", { members: ["binary_sensor.hall"] }),
        state("binary_sensor.outer", {
          members: ["binary_sensor.hall", "binary_sensor.inner", "binary_sensor.hall"],
        }),
      ],
      registry: [group("binary_sensor.inner"), group("binary_sensor.outer")],
    });

    expect(classes.get("binary_sensor.outer")).toEqual(["motion"]);
  });

  it("a group HA shows no members of is null, and so is a group around it", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        unavailable("binary_sensor.silent"),
        state("binary_sensor.outer", { members: ["binary_sensor.hall", "binary_sensor.silent"] }),
      ],
      registry: [
        group("binary_sensor.silent"),
        group("binary_sensor.outer"),
        // Disabled: a registry entry and no state
        group("binary_sensor.disabled"),
      ],
    });

    expect(classes.get("binary_sensor.silent")).toBeNull();
    expect(classes.get("binary_sensor.outer")).toBeNull();
    expect(classes.get("binary_sensor.disabled")).toBeNull();
  });

  it("a disabled group inside has no state and is left out like any member HA does not run", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        state("binary_sensor.outer", {
          members: ["binary_sensor.hall", "binary_sensor.disabled"],
        }),
      ],
      registry: [group("binary_sensor.outer"), group("binary_sensor.disabled")],
    });

    expect(classes.get("binary_sensor.outer")).toEqual(["motion"]);
  });

  it("a group from YAML without a registry entry is not known as a group while unavailable", () => {
    // No members at it and no registry entry: nothing says it is a group (a known limit)
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        unavailable("binary_sensor.yaml_group"),
        state("binary_sensor.outer", {
          members: ["binary_sensor.hall", "binary_sensor.yaml_group"],
        }),
      ],
      registry: [group("binary_sensor.outer")],
    });

    expect(classes.has("binary_sensor.yaml_group")).toBe(false);
    // Around it, it counts as a member without a class
    expect(sorted(classes.get("binary_sensor.outer"))).toEqual(["motion", null]);
  });

  it("an unavailable group inside with a class of its own counts with that class", () => {
    const classes = groupClassesOf({
      states: [
        {
          entity_id: "binary_sensor.silent",
          state: "unavailable",
          attributes: { device_class: "motion" },
        },
        state("binary_sensor.outer", { members: ["binary_sensor.silent"] }),
      ],
      registry: [group("binary_sensor.silent"), group("binary_sensor.outer")],
    });

    expect(classes.get("binary_sensor.outer")).toEqual(["motion"]);
  });

  it("knows old groups and groups from YAML without a registry entry", () => {
    const classes = groupClassesOf({
      states: [
        MOTION_A,
        PRESENCE,
        state("group.all_sensors", { members: ["binary_sensor.hall", "binary_sensor.presence"] }),
        state("binary_sensor.from_yaml", { members: ["binary_sensor.hall"] }),
      ],
      registry: [],
    });

    expect(sorted(classes.get("group.all_sensors"))).toEqual(["motion", "occupancy"]);
    expect(classes.get("binary_sensor.from_yaml")).toEqual(["motion"]);
  });

  it("an old group with a registry entry keeps the members HA shows", () => {
    const classes = groupClassesOf({
      states: [MOTION_A, state("group.registered", { members: ["binary_sensor.hall"] })],
      registry: [group("group.registered")],
    });

    expect(classes.get("group.registered")).toEqual(["motion"]);
  });

  it("names groups only: a template that lists entities and a plain entity are not in it", () => {
    const classes = groupClassesOf({
      states: [MOTION_A, state("binary_sensor.template", { members: ["binary_sensor.hall"] })],
      registry: [{ entity_id: "binary_sensor.template", platform: "template" }],
    });

    expect(classes.has("binary_sensor.template")).toBe(false);
    expect(classes.has("binary_sensor.hall")).toBe(false);
    expect(classes.size).toBe(0);
  });
});
