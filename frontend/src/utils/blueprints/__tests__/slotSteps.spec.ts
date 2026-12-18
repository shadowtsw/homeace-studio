import { describe, expect, it } from "vitest";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { DisplayBlock, FlowChange } from "@/types/editor";

import { applyStepChange, laneBlocks, laneConfig, slotListKey } from "../slotSteps";

const of = (kind: string) => ({ selector: { kind, options: {} } }) as Pick<Ingredient, "selector">;
const turnOn = { action: "light.turn_on", target: { entity_id: "light.terrace" } };
const notify = { action: "notify.notify", data: { message: "Hallo" } };
/** HA's short form of a template condition, blanks and line break as someone wrote them. */
const FORMULA = "{{ is_state('sun.sun', 'above_horizon')\n   and not is_state('x.y', \"on\") }}  ";
const stateIs = (entity: string, state: string) => ({
  condition: "state",
  entity_id: `binary_sensor.${entity}`,
  state,
});

describe("own steps in a place (0.17 point 6)", () => {
  it("knows the editor's list for each kind of place", () => {
    expect(slotListKey(of("action"))).toBe("actions");
    expect(slotListKey(of("condition"))).toBe("conditions");
    expect(slotListKey(of("trigger"))).toBe("triggers");
    expect(slotListKey(of("entity"))).toBeNull();
  });

  it("reads one step alone as a list and keeps what is no mapping (Session 110, finding 1)", () => {
    expect(laneConfig("actions", turnOn)).toEqual({ actions: [turnOn] });
    expect(laneConfig("actions", [turnOn, "x", 3, notify])).toEqual({
      actions: [turnOn, "x", 3, notify],
    });
    expect(laneConfig("conditions", FORMULA)).toEqual({ conditions: [FORMULA] });
    // Only what holds nothing goes
    expect(laneConfig("actions", [null, turnOn, " "])).toEqual({ actions: [turnOn] });
    expect(laneConfig("conditions", undefined)).toEqual({ conditions: [] });
  });

  it("saves a formula as text as it was when something else in the place changes", () => {
    const door = stateIs("door", "on");
    const window = stateIs("window", "off");
    const value = [door, FORMULA, window];
    const after = (change: FlowChange) => applyStepChange({ listKey: "conditions", value, change });
    const listPath = ["conditions"];

    expect(after({ type: "set", path: ["conditions", 0, "state"], value: "off" })).toEqual([
      stateIs("door", "off"),
      FORMULA,
      window,
    ]);
    expect(after({ type: "insert", listPath, item: door })).toEqual([...value, door]);
    expect(after({ type: "remove", listPath, index: 0 })).toEqual([FORMULA, window]);
    expect(after({ type: "duplicate", listPath, index: 2 })).toEqual([...value, window]);
    // Moved itself, it is still the same text
    expect(after({ type: "move", listPath, from: 1, to: 0 })).toEqual([FORMULA, door, window]);
    // And the last one left is a value, not "nothing"
    expect(
      applyStepChange({
        listKey: "conditions",
        value: [FORMULA, door],
        change: { type: "remove", listPath, index: 1 },
      }),
    ).toEqual([FORMULA]);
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
