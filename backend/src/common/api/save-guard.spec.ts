import { ConflictException } from "@nestjs/common";

import { isBehindHa, refuseIfChangedInHa } from "./save-guard";

const ENTITY = "scene.abend";
const base = { "light.flur": { state: "on" } };
const mine = { "light.flur": { state: "on", brightness: 120 } };
const others = { "light.flur": { state: "off" } };

describe("refuseIfChangedInHa", () => {
  it("lets a save through while HA holds what the edits started from, key order aside", () => {
    const current = { "light.flur": { state: "on" } };

    expect(() =>
      refuseIfChangedInHa({ entityId: ENTITY, base, current, sent: mine }),
    ).not.toThrow();
  });

  it("refuses when someone else saved something else meanwhile", () => {
    expect(() =>
      refuseIfChangedInHa({ entityId: ENTITY, base, current: others, sent: mine }),
    ).toThrow(ConflictException);
  });

  // Session 146, list point 1: the save reached HA, only its answer was lost
  it("lets a save through when HA already holds exactly what is sent", () => {
    const current = { "light.flur": { brightness: 120, state: "on" } };

    expect(() =>
      refuseIfChangedInHa({ entityId: ENTITY, base, current, sent: mine }),
    ).not.toThrow();
  });

  it("refuses as before when it is not told what is sent", () => {
    expect(() => refuseIfChangedInHa({ entityId: ENTITY, base, current: mine })).toThrow(
      ConflictException,
    );
  });

  it("overwrites without a base, as before 0.17.0", () => {
    expect(() =>
      refuseIfChangedInHa({ entityId: ENTITY, base: undefined, current: others, sent: mine }),
    ).not.toThrow();
    expect(isBehindHa({ base: undefined, current: others })).toBe(false);
  });
});
