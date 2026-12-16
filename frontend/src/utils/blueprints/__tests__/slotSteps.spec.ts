import { describe, expect, it } from "vitest";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { DisplayBlock } from "@/types/editor";

import { applyStepChange, laneBlocks, laneConfig, slotListKey, stepsOf } from "../slotSteps";

const of = (kind: string) => ({ selector: { kind, options: {} } }) as Pick<Ingredient, "selector">;
const turnOn = { action: "light.turn_on", target: { entity_id: "light.terrace" } };
const notify = { action: "notify.notify", data: { message: "Hallo" } };

describe("own steps in a place (0.17 point 6)", () => {
  it("knows the editor's list for each kind of place", () => {
    expect(slotListKey(of("action"))).toBe("actions");
    expect(slotListKey(of("condition"))).toBe("conditions");
    expect(slotListKey(of("trigger"))).toBe("triggers");
    expect(slotListKey(of("entity"))).toBeNull();
  });

  it("reads one step alone as a list and drops what is no step", () => {
    expect(stepsOf(turnOn)).toEqual([turnOn]);
    expect(stepsOf([turnOn, "x", 3, notify])).toEqual([turnOn, notify]);
    expect(stepsOf("light.turn_on")).toEqual([]);
    expect(stepsOf(undefined)).toEqual([]);
    expect(laneConfig("conditions", undefined)).toEqual({ conditions: [] });
  });

  it("applies the editor's changes to the steps and leaves the value out when none is left", () => {
    const added = applyStepChange({
      listKey: "actions",
      value: undefined,
      change: { type: "insert", listPath: ["actions"], item: turnOn },
    });
    expect(added).toEqual([turnOn]);

    const two = applyStepChange({
      listKey: "actions",
      value: added,
      change: { type: "insert", listPath: ["actions"], item: notify },
    });
    const moved = applyStepChange({
      listKey: "actions",
      value: two,
      change: { type: "move", listPath: ["actions"], from: 1, to: 0 },
    });
    expect(moved).toEqual([notify, turnOn]);

    const changed = applyStepChange({
      listKey: "actions",
      value: moved,
      change: { type: "set", path: ["actions", 0, "data", "message"], value: "Tschüss" },
    });
    expect(changed?.[0]).toEqual({ action: "notify.notify", data: { message: "Tschüss" } });
    expect(moved?.[0]).toEqual(notify);

    expect(
      applyStepChange({
        listKey: "actions",
        value: [turnOn],
        change: { type: "remove", listPath: ["actions"], index: 0 },
      }),
    ).toBeUndefined();
  });

  it("gives the lane's blocks ids of their own, branches too", () => {
    const block = (id: string, children: DisplayBlock[] = []): DisplayBlock =>
      ({
        id,
        branches: children.length > 0 ? [{ label: "dann", blocks: children, add: [] }] : [],
      }) as unknown as DisplayBlock;

    const [outer] = laneBlocks([block("actions.0", [block("actions.0.then.0")])], "after");
    expect(outer?.id).toBe("slot:after:actions.0");
    expect(outer?.branches[0]?.blocks[0]?.id).toBe("slot:after:actions.0.then.0");
  });
});
