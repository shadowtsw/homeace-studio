import { describe, expect, it } from "vitest";
import { reactive } from "vue";

import type { FlowChange } from "@/types/editor";

import { applyFlowChange } from "../flowChanges";
import { landingListOf, remapFolded } from "../foldState";
import { isIntoItself, isSamePlace, landedId, landingOf } from "../moveBlock";

type MoveTo = Extract<FlowChange, { type: "moveTo" }>;

const moveTo = (
  from: [(string | number)[], number],
  to: [(string | number)[], number],
): MoveTo => ({
  type: "moveTo",
  from: { listPath: from[0], index: from[1] },
  to: { listPath: to[0], index: to[1] },
});

/** A Wenn / Dann of HA: its condition and its steps. */
const ifThen = (state: string, steps: unknown[]): Record<string, unknown> => ({
  if: [{ condition: "state", state }],
  // oxlint-disable-next-line unicorn/no-thenable
  then: steps,
});

const hell = { action: "script.hell" };
const dunkel = { action: "script.dunkel" };
const aus = { action: "script.aus" };

/** The SOMRIG switch in short: three Wenn / Dann, each with one script. */
const config = (): Record<string, unknown> => ({
  triggers: [{ trigger: "state", entity_id: "event.somrig" }],
  conditions: [],
  actions: [
    ifThen("1_short_release", [hell]),
    ifThen("1_long_press", [dunkel]),
    ifThen("2_short_release", [aus]),
  ],
});

describe("a place that cannot take the block (review of Session 110, finding 6)", () => {
  const blocked = (): Record<string, unknown> => ({
    actions: [{ choose: ["{{ options }}"] }, { repeat: "{{ repeat }}" }, { delay: 5 }],
  });

  it.each([
    ["an option that is a text", ["actions", 0, "choose", 0, "sequence"]],
    ["a repeat that is a text", ["actions", 1, "repeat", "sequence"]],
  ])("%s: the block stays where it was", (_name, listPath) => {
    const before = blocked();
    const change = moveTo([["actions"], 2], [listPath, 0]);

    expect(applyFlowChange({ config: before, change })).toEqual(blocked());
  });
});

describe("landingOf", () => {
  it("counts a place further down its own list one less, since the block left it", () => {
    expect(landingOf(moveTo([["actions"], 0], [["actions"], 3]))).toEqual({
      listPath: ["actions"],
      index: 2,
    });
    expect(landingOf(moveTo([["actions"], 2], [["actions"], 0]))).toEqual({
      listPath: ["actions"],
      index: 0,
    });
  });

  it("moves a list inside a block further down the same list up by one", () => {
    expect(landingOf(moveTo([["actions"], 0], [["actions", 2, "then"], 1]))).toEqual({
      listPath: ["actions", 1, "then"],
      index: 1,
    });
    // above it nothing moves
    expect(landingOf(moveTo([["actions"], 2], [["actions", 0, "then"], 1]))).toEqual({
      listPath: ["actions", 0, "then"],
      index: 1,
    });
    // from a branch out to the section: the section's places stay
    expect(landingOf(moveTo([["actions", 1, "then"], 0], [["actions"], 3]))).toEqual({
      listPath: ["actions"],
      index: 3,
    });
  });

  it("does not take a longer index for the same one (actions.1 vs actions.10)", () => {
    expect(landingOf(moveTo([["actions"], 1], [["actions", 10, "then"], 0]))).toEqual({
      listPath: ["actions", 9, "then"],
      index: 0,
    });
  });

  it("refuses a block into its own branches", () => {
    const into = moveTo([["actions"], 1], [["actions", 1, "then"], 0]);
    expect(isIntoItself(into)).toBe(true);
    expect(landingOf(into)).toBeNull();
    expect(landedId(into)).toBeNull();
    // the next block is not inside it
    expect(isIntoItself(moveTo([["actions"], 1], [["actions", 10, "then"], 0]))).toBe(false);
  });

  it("knows a drop right before or after the block itself changes nothing", () => {
    expect(isSamePlace(moveTo([["actions"], 1], [["actions"], 1]))).toBe(true);
    expect(isSamePlace(moveTo([["actions"], 1], [["actions"], 2]))).toBe(true);
    expect(isSamePlace(moveTo([["actions"], 1], [["actions"], 3]))).toBe(false);
    expect(isSamePlace(moveTo([["actions"], 1], [["actions", 0, "then"], 0]))).toBe(false);
  });
});

describe("applyFlowChange moveTo", () => {
  it("moves a step into the branch of another Wenn / Dann, at the place shown", () => {
    const moved = applyFlowChange({
      config: config(),
      change: moveTo([["actions", 0, "then"], 0], [["actions", 1, "then"], 0]),
    });

    expect(moved.actions).toEqual([
      ifThen("1_short_release", []),
      ifThen("1_long_press", [hell, dunkel]),
      ifThen("2_short_release", [aus]),
    ]);
  });

  it("moves a whole Wenn / Dann into a branch further down", () => {
    const moved = applyFlowChange({
      config: config(),
      change: moveTo([["actions"], 0], [["actions", 2, "then"], 1]),
    });
    const actions = moved.actions as Record<string, unknown>[];

    expect(actions).toHaveLength(2);
    expect(actions[1]).toEqual(ifThen("2_short_release", [aus, ifThen("1_short_release", [hell])]));
  });

  it("creates the list HA does not have yet (a Sonst)", () => {
    const moved = applyFlowChange({
      config: config(),
      change: moveTo([["actions", 2, "then"], 0], [["actions", 0, "else"], 0]),
    });
    const actions = moved.actions as Record<string, unknown>[];

    expect(actions[0]?.else).toEqual([{ action: "script.aus" }]);
    expect(actions[2]?.then).toEqual([]);
  });

  it("takes a single item where HA allows one, and moves within one list", () => {
    const single = { triggers: { trigger: "state" }, actions: [{ delay: 1 }, { delay: 2 }] };

    const moved = applyFlowChange({
      config: single,
      change: moveTo([["actions"], 0], [["actions"], 2]),
    });
    expect(moved.actions).toEqual([{ delay: 2 }, { delay: 1 }]);

    const fromSingle = applyFlowChange({
      config: { if: { condition: "state" }, conditions: [] },
      change: moveTo([["if"], 0], [["conditions"], 0]),
    });
    expect(fromSingle).toEqual({ if: [], conditions: [{ condition: "state" }] });
  });

  it("leaves the config as it is into itself, to the same place or from nowhere", () => {
    const start = config();

    expect(
      applyFlowChange({
        config: start,
        change: moveTo([["actions"], 0], [["actions", 0, "then"], 0]),
      }),
    ).toBe(start);
    expect(
      applyFlowChange({ config: start, change: moveTo([["actions"], 0], [["actions"], 1]) }),
    ).toBe(start);
    expect(
      applyFlowChange({ config: start, change: moveTo([["actions"], 7], [["actions"], 0]) }),
    ).toBe(start);
  });

  it("never changes the config it was given, also a reactive one", () => {
    const start = reactive(config());
    const before = JSON.stringify(start);

    applyFlowChange({
      config: start,
      change: moveTo([["actions"], 0], [["actions", 2, "then"], 0]),
    });

    expect(JSON.stringify(start)).toBe(before);
  });
});

describe("remapFolded moveTo", () => {
  it("takes the block and what is folded inside it along, and shifts the rest", () => {
    const ids = new Set(["actions.0", "actions.0.then.0", "actions.1", "actions.2"]);

    const next = remapFolded({
      ids,
      change: moveTo([["actions"], 0], [["actions", 2, "then"], 0]),
    });

    // actions.1 → actions.0, actions.2 → actions.1, the moved block lands in its "then"
    expect([...next].sort()).toEqual([
      "actions.0",
      "actions.1",
      "actions.1.then.0",
      "actions.1.then.0.then.0",
    ]);
  });

  it("shifts the blocks below the new place down", () => {
    const next = remapFolded({
      ids: new Set(["actions.1.then.0", "actions.1.then.1"]),
      change: moveTo([["actions", 0, "then"], 0], [["actions", 1, "then"], 1]),
    });

    expect([...next].sort()).toEqual(["actions.1.then.0", "actions.1.then.2"]);
  });

  it("changes nothing for a move into itself", () => {
    const ids = new Set(["actions.0"]);
    const next = remapFolded({
      ids,
      change: moveTo([["actions"], 0], [["actions", 0, "then"], 0]),
    });

    expect([...next]).toEqual(["actions.0"]);
  });

  it("names the list a moved block lands in, so the blocks around it open", () => {
    expect(landingListOf(moveTo([["actions"], 0], [["actions", 2, "then"], 0]))).toEqual([
      "actions",
      1,
      "then",
    ]);
    expect(landingListOf({ type: "remove", listPath: ["actions"], index: 0 })).toBeNull();
  });
});
