// Copied from core/blueprints/import/__tests__/groupFit.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { entityPasses, GROUP_FIT, groupFitOf } from "../groupFit";
import { entityFits, readThingFilter, type EntityFacts, type ThingFilter } from "../selectors";

const filterOf = (...filters: Record<string, unknown>[]): ThingFilter =>
  readThingFilter({ kind: "entity", options: { filter: filters } });

const MOTION = filterOf({ domain: "binary_sensor", device_class: "motion" });

function group(
  memberClasses: EntityFacts["memberClasses"],
  overrides: Partial<EntityFacts> = {},
): EntityFacts {
  return {
    entityId: "binary_sensor.hall_group",
    deviceClass: null,
    integration: "group",
    deviceId: null,
    areaId: null,
    ...(memberClasses === undefined ? {} : { memberClasses }),
    ...overrides,
  };
}

/** What its members do to whether a group fits (0.17.3). */
describe("groupFitOf", () => {
  it("a group whose members all have the class fits, because of them", () => {
    const entity = group(["motion"]);

    expect(entityFits(entity, MOTION)).toBe(true);
    expect(groupFitOf(entity, MOTION)).toBe(GROUP_FIT.byMembers);
    expect(entityPasses(entity, MOTION)).toBe(true);
  });

  it("the integration is checked on the group itself: its members never make it a ZHA entity", () => {
    const zha = filterOf({ domain: "binary_sensor", device_class: "motion", integration: "zha" });
    const entity = group(["motion"]);

    expect(entityFits(entity, zha)).toBe(false);
    expect(groupFitOf(entity, zha)).toBe(GROUP_FIT.none);
    expect(entityPasses(entity, zha)).toBe(false);
  });

  it("the kind is checked on the group itself: a binary sensor group is no light", () => {
    const light = filterOf({ domain: "light" });

    expect(entityFits(group(["motion"]), light)).toBe(false);
    expect(groupFitOf(group(["motion"]), light)).toBe(GROUP_FIT.none);
    expect(groupFitOf(group(null), light)).toBe(GROUP_FIT.none);
  });

  it("mixed members: it does not fit, and the members are why", () => {
    const entity = group(["motion", "occupancy"]);

    expect(entityFits(entity, MOTION)).toBe(false);
    expect(groupFitOf(entity, MOTION)).toBe(GROUP_FIT.notAll);
    expect(entityPasses(entity, MOTION)).toBe(false);
  });

  it("a member without a class: not all; a group without members HA runs says so itself", () => {
    expect(groupFitOf(group(["motion", null]), MOTION)).toBe(GROUP_FIT.notAll);
    expect(groupFitOf(group([null]), MOTION)).toBe(GROUP_FIT.notAll);

    const empty = group([]);
    expect(entityFits(empty, MOTION)).toBe(false);
    expect(groupFitOf(empty, MOTION)).toBe(GROUP_FIT.noMembers);
    expect(entityPasses(empty, MOTION)).toBe(false);
    // Kind and integration are still asked at the group itself
    expect(groupFitOf(empty, filterOf({ domain: "light" }))).toBe(GROUP_FIT.none);
  });

  it("HA shows no members: not offered, but never called wrong", () => {
    const entity = group(null);

    expect(entityFits(entity, MOTION)).toBe(false);
    expect(groupFitOf(entity, MOTION)).toBe(GROUP_FIT.open);
    expect(entityPasses(entity, MOTION)).toBe(true);
  });

  it("a group with a class of its own counts by that class alone", () => {
    const door = group(["motion"], { deviceClass: "door" });
    const motion = group(["door"], { deviceClass: "motion" });

    expect(entityFits(door, MOTION)).toBe(false);
    expect(groupFitOf(door, MOTION)).toBe(GROUP_FIT.none);
    expect(entityFits(motion, MOTION)).toBe(true);
    expect(groupFitOf(motion, MOTION)).toBe(GROUP_FIT.none);
  });

  it("a plain entity with the wrong class is simply wrong", () => {
    const door = group(undefined, { entityId: "binary_sensor.door", deviceClass: "door" });
    const plain = group(undefined, { entityId: "binary_sensor.plain" });

    expect(groupFitOf(door, MOTION)).toBe(GROUP_FIT.none);
    expect(entityPasses(door, MOTION)).toBe(false);
    expect(groupFitOf(plain, MOTION)).toBe(GROUP_FIT.none);
    expect(entityPasses(plain, MOTION)).toBe(false);
  });

  it("a filter without a class never fits because of members", () => {
    const anyBinary = filterOf({ domain: "binary_sensor" });

    expect(entityFits(group(["motion"]), anyBinary)).toBe(true);
    expect(groupFitOf(group(["motion"]), anyBinary)).toBe(GROUP_FIT.none);
    expect(groupFitOf(group(null), anyBinary)).toBe(GROUP_FIT.none);
    expect(groupFitOf(group([]), anyBinary)).toBe(GROUP_FIT.none);
    expect(groupFitOf(group(["motion"]), { entities: [], devices: [] })).toBe(GROUP_FIT.none);
  });

  it("several filters: fitting one without a class is not because of the members", () => {
    const either = filterOf(
      { domain: "binary_sensor", device_class: "motion" },
      { domain: "binary_sensor" },
    );
    const second = filterOf(
      { domain: "light" },
      { domain: "binary_sensor", device_class: ["motion", "occupancy"] },
    );

    expect(groupFitOf(group(["motion"]), either)).toBe(GROUP_FIT.none);
    expect(groupFitOf(group(["motion", "occupancy"]), second)).toBe(GROUP_FIT.byMembers);
    expect(groupFitOf(group(["door"]), second)).toBe(GROUP_FIT.notAll);
    expect(groupFitOf(group(null), second)).toBe(GROUP_FIT.open);
  });
});
