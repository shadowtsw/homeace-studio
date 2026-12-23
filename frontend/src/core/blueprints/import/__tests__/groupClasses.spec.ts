// Copied from core/blueprints/import/__tests__/groupClasses.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { classFits, type Classed } from "../groupClasses";

/** A group without a class of its own counts as what all its members are (0.17.3). */
describe("classFits", () => {
  const cases: { name: string; entity: Classed; classes: string[]; fits: boolean }[] = [
    {
      name: "no class asked for: anything fits",
      entity: { deviceClass: null },
      classes: [],
      fits: true,
    },
    {
      name: "no class asked for: a group nobody can tell of fits too",
      entity: { deviceClass: null, memberClasses: null },
      classes: [],
      fits: true,
    },
    {
      name: "its own class is asked for",
      entity: { deviceClass: "motion" },
      classes: ["motion", "occupancy"],
      fits: true,
    },
    {
      name: "its own class is another one",
      entity: { deviceClass: "door" },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "its own class wins over the members: wrong own class, fitting members",
      entity: { deviceClass: "door", memberClasses: ["motion"] },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "its own class wins over the members: fitting own class, other members",
      entity: { deviceClass: "motion", memberClasses: ["door", null] },
      classes: ["motion"],
      fits: true,
    },
    {
      name: "no class of its own, every member has the class",
      entity: { deviceClass: null, memberClasses: ["motion"] },
      classes: ["motion"],
      fits: true,
    },
    {
      name: "one member without a class",
      entity: { deviceClass: null, memberClasses: ["motion", null] },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "one member with another class",
      entity: { deviceClass: null, memberClasses: ["motion", "occupancy"] },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "no members HA runs",
      entity: { deviceClass: null, memberClasses: [] },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "HA shows no members right now",
      entity: { deviceClass: null, memberClasses: null },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "no group at all, and no class",
      entity: { deviceClass: null },
      classes: ["motion"],
      fits: false,
    },
    {
      name: "two classes asked for, the members mixed from both",
      entity: { deviceClass: null, memberClasses: ["motion", "occupancy"] },
      classes: ["motion", "occupancy"],
      fits: true,
    },
  ];

  it.each(cases)("$name", ({ entity, classes, fits }) => {
    expect(classFits(entity, classes)).toBe(fits);
  });
});
