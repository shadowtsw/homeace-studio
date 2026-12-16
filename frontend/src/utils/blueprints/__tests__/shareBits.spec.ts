import { describe, expect, it } from "vitest";

import { PRIVATE_IN, PRIVATE_KIND, type PrivateBit } from "@/core/blueprints/recipe/privateBits";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";

import type { FixedPlace } from "../ownPlaces";
import { blockAt, linesOf, shareTargetOf } from "../shareBits";

const block = (id: string, branches: DisplayBlock[][] = []): DisplayBlock =>
  ({ id, chips: [], branches: branches.map((blocks) => ({ blocks })) }) as unknown as DisplayBlock;

const FLOW = {
  triggers: [block("triggers.0")],
  conditions: [block("conditions.0")],
  actions: [block("actions.0", [[block("actions.0.then.0"), block("actions.0.then.1")]])],
} as unknown as DisplayFlow;

const bit = (where: PrivateBit["where"], isFormula = false): PrivateBit => ({
  id: "x",
  kind: PRIVATE_KIND.entity,
  value: "sensor.x",
  where,
  isFormula,
  isStrong: false,
});

const FIXED = [{ path: "actions.0.then.1.data.url" }] as FixedPlace[];

describe("shareTargetOf: where a finding is changed (0.17 sharing, question 3)", () => {
  it("leads a default or an ingredient's words to the ingredient's window", () => {
    expect(
      shareTargetOf({
        bit: bit({ in: PRIVATE_IN.default, ingredient: "lamp", path: "" }),
        fixedPlaces: FIXED,
        flow: FLOW,
      }),
    ).toEqual({ kind: "ingredient", key: "lamp" });
    expect(
      shareTargetOf({
        bit: bit({ in: PRIVATE_IN.words, ingredient: "lamp", field: "description" }),
        fixedPlaces: FIXED,
        flow: FLOW,
      }),
    ).toEqual({ kind: "ingredient", key: "lamp" });
  });

  it("leads a fixed value to its tile, also from a path inside it", () => {
    expect(
      shareTargetOf({
        bit: bit({ in: PRIVATE_IN.flow, path: "actions.0.then.1.data.url" }),
        fixedPlaces: FIXED,
        flow: FLOW,
      }),
    ).toEqual({ kind: "fixed", path: "actions.0.then.1.data.url" });
  });

  it("leads an action name or a formula only to its step (owner 11.12., question B)", () => {
    expect(
      shareTargetOf({
        bit: bit({ in: PRIVATE_IN.flow, path: "actions.0.then.0.action" }),
        fixedPlaces: FIXED,
        flow: FLOW,
      }),
    ).toEqual({ kind: "step", blockId: "actions.0.then.0" });
    expect(
      shareTargetOf({
        bit: bit({ in: PRIVATE_IN.flow, path: "actions.0.then.1.data.url" }, true),
        fixedPlaces: FIXED,
        flow: FLOW,
      }),
    ).toEqual({ kind: "step", blockId: "actions.0.then.1" });
  });

  it("has no place for the blueprint's own name or description", () => {
    expect(
      shareTargetOf({
        bit: bit({ in: PRIVATE_IN.words, ingredient: null, field: "name" }),
        fixedPlaces: FIXED,
        flow: FLOW,
      }),
    ).toEqual({ kind: "none" });
  });
});

describe("blockAt and linesOf", () => {
  it("finds the innermost step, never a step whose ID only starts the same", () => {
    expect(blockAt(FLOW, "actions.0.then.1.data")).toBe("actions.0.then.1");
    expect(blockAt(FLOW, "actions.0.conditions.0")).toBe("actions.0");
    expect(blockAt(FLOW, "actions.01")).toBeNull();
  });

  it("finds the lines of a value, plain or escaped in double quotes", () => {
    const text = 'a: sensor.x\nb: "say \\"hi\\""\nc: sensor.xy';
    expect(linesOf(text, "sensor.x")).toEqual([1]);
    expect(linesOf(text, 'say "hi"')).toEqual([2]);
    expect(linesOf(text, "")).toEqual([]);
  });
});
