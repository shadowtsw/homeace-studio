import { describe, expect, it } from "vitest";

import { createSlotEnds } from "../slotEnds";

/** Each end writes down what it was handed. */
function ends() {
  const calls: string[] = [];
  const slotEnds = createSlotEnds();
  const end = (name: string) => (entityId: string) => calls.push(`${name}:${entityId}`);
  return { calls, slotEnds, end };
}

describe("the ends of the places for own steps (0.17.0, Funde 21, 36, 37)", () => {
  it("a click goes to the lane where the flow shows it, not to the tile", () => {
    const { calls, slotEnds, end } = ends();
    slotEnds.registerTile("after", end("tile"));
    slotEnds.registerLane("after", end("lane"));

    expect(slotEnds.append("after", "scene.cosy")).toBe(true);
    expect(calls).toEqual(["lane:scene.cosy"]);
  });

  it("a click goes to the tile while the flow is folded and has no lane (Fund 37)", () => {
    const { calls, slotEnds, end } = ends();
    slotEnds.registerTile("after", end("tile"));
    const forgetLane = slotEnds.registerLane("after", end("lane"));
    forgetLane();

    expect(slotEnds.append("after", "scene.cosy")).toBe(true);
    expect(calls).toEqual(["tile:scene.cosy"]);
  });

  it("letting go on the tile always goes to the tile, also with the lane shown (Fund 36)", () => {
    const { calls, slotEnds, end } = ends();
    slotEnds.registerLane("after", end("lane"));
    slotEnds.registerTile("after", end("tile"));

    expect(slotEnds.appendAtTile("after", "scene.cosy")).toBe(true);
    expect(calls).toEqual(["tile:scene.cosy"]);
  });

  it("says when no end of the place is on the page", () => {
    const { calls, slotEnds, end } = ends();
    slotEnds.registerLane("after", end("lane"));

    expect(slotEnds.append("before", "scene.cosy")).toBe(false);
    expect(slotEnds.appendAtTile("after", "scene.cosy")).toBe(false);
    expect(calls).toEqual([]);
  });

  it("forgets an end only for the one that registered it", () => {
    const { calls, slotEnds, end } = ends();
    const forgetOld = slotEnds.registerLane("after", end("old"));
    slotEnds.registerLane("after", end("new"));
    forgetOld();

    slotEnds.append("after", "scene.cosy");
    expect(calls).toEqual(["new:scene.cosy"]);
  });
});
