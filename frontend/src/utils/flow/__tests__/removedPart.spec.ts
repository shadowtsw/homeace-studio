import { describe, expect, it } from "vitest";

import type { ConfigPath, FlowChange } from "@/types/editor";

import { applyFlowChange } from "../flowChanges";
import type { ListPlace } from "../moveBlock";
import { followPart, putBackChange, removedPartOf, type RemovedPart } from "../removedPart";

type Config = Record<string, unknown>;
type Step = { id: string; then?: Step[] };
type Removal = ListPlace & { type: "remove" };

/** Four steps, the second and the third with steps of their own. */
const CONFIG = {
  actions: [
    { id: "a" },
    { id: "b", then: [{ id: "b1" }, { id: "b2" }] }, // oxlint-disable-line unicorn/no-thenable
    { id: "c", then: [{ id: "c1", then: [{ id: "c1x" }] }] }, // oxlint-disable-line unicorn/no-thenable
    { id: "d" },
  ],
};

const indexes = (count: number): number[] => Array.from({ length: count }, (_item, index) => index);

/** Every list of a config with its length. */
function listsOf(config: Config): { listPath: ConfigPath; count: number }[] {
  const visit = (
    steps: Step[],
    listPath: ConfigPath,
  ): { listPath: ConfigPath; count: number }[] => [
    { listPath, count: steps.length },
    ...steps.flatMap(({ then }, index) => (then ? visit(then, [...listPath, index, "then"]) : [])),
  ];
  return visit(config.actions as Step[], ["actions"]);
}

/** The removal of every step of a config, at any depth. */
const removalsOf = (config: Config): Removal[] =>
  listsOf(config).flatMap(({ listPath, count }) =>
    indexes(count).map((index): Removal => ({ type: "remove", listPath, index })),
  );

/** Every change the editor can make there: each removal, copy and switch, every move. */
function changesOf(config: Config): FlowChange[] {
  const lists = listsOf(config);
  const places = removalsOf(config).map(({ listPath, index }) => ({ listPath, index }));
  const targets = lists.flatMap(({ listPath, count }) =>
    indexes(count + 1).map((index) => ({ listPath, index })),
  );
  return [
    ...places.flatMap((place): FlowChange[] => [
      { type: "remove", ...place },
      { type: "duplicate", ...place },
      { type: "toggle", ...place },
      { type: "set", path: [...place.listPath, place.index, "alias"], value: "x" },
      ...targets.map((to): FlowChange => ({ type: "moveTo", from: place, to })),
    ]),
    ...lists.flatMap(({ listPath, count }): FlowChange[] => [
      { type: "insert", listPath, item: { id: "new" } },
      ...indexes(count).flatMap((from) =>
        indexes(count).map((to): FlowChange => ({ type: "move", listPath, from, to })),
      ),
    ]),
  ];
}

const apply = (config: Config, change: FlowChange): Config => applyFlowChange({ config, change });

/** The ids of the list at a path, in order. */
function idsAt(config: Config, listPath: ConfigPath): string[] {
  let value: unknown = config;
  for (const part of listPath) value = (value as Record<string | number, unknown>)[part];
  return (value as Step[]).map(({ id }) => id);
}

/** What went wrong when the removed step goes back after one change; null when all is right. */
function faultOf({ removal, change }: { removal: Removal; change: FlowChange }): string | null {
  const now = apply(apply(CONFIG, removal), change);
  const part = followPart({ part: removedPartOf(removal) as RemovedPart, change });
  // Only where the block around it went
  if (!part) return change.type === "remove" ? null : "lost";

  const back = apply(now, putBackChange(part, { id: "back" }));
  const at = { listPath: part.path.slice(0, -1), index: Number(part.path.at(-1)) };
  if (JSON.stringify(apply(back, { type: "remove", ...at })) !== JSON.stringify(now)) {
    return "something done since is lost";
  }
  // Between the two it stood between, as long as nothing was copied or moved
  if (["duplicate", "move", "moveTo"].includes(change.type)) return null;
  const before = idsAt(CONFIG, removal.listPath);
  const ids = idsAt(back, at.listPath);
  const isBeside = (side: -1 | 1): boolean => {
    const neighbour = before[removal.index + side];
    return !neighbour || !ids.includes(neighbour) || ids[at.index + side] === neighbour;
  };
  return isBeside(-1) && isBeside(1) ? null : "not between its neighbours";
}

describe("a removed part and its place (0.17.1)", () => {
  it("goes back to its place after any one change, and nothing of that change is lost", () => {
    const cases = removalsOf(CONFIG).flatMap((removal) =>
      changesOf(apply(CONFIG, removal)).map((change) => ({ removal, change })),
    );
    const faults = cases
      .map((item) => ({ ...item, fault: faultOf(item) }))
      .filter(({ fault }) => fault !== null);

    expect(cases.length).toBeGreaterThan(400);
    expect(faults).toEqual([]);
  });

  it("goes along with the block around it when that one moves", () => {
    const part = { kind: "item" as const, path: ["actions", 2, "then", 1] };
    const change: FlowChange = {
      type: "moveTo",
      from: { listPath: ["actions"], index: 2 },
      to: { listPath: ["actions", 0, "then"], index: 1 },
    };

    expect(followPart({ part, change })?.path).toEqual(["actions", 0, "then", 1, "then", 1]);
  });

  it("is lost when the block around it goes, and when its list gets another value", () => {
    const part = { kind: "item" as const, path: ["actions", 0, "else", 0] };
    const changes: FlowChange[] = [
      { type: "remove", listPath: ["actions"], index: 0 },
      { type: "set", path: ["actions", 0, "else"], value: undefined },
      { type: "set", path: ["actions", 0, "else"], value: [{ id: "x" }] },
    ];

    for (const change of changes) expect(followPart({ part, change })).toBeNull();
  });

  it("knows „Sonst“ as a part, not every value that goes", () => {
    const path = ["actions", 0, "default"];

    expect(removedPartOf({ type: "set", path, value: undefined, isBranch: true })).toEqual({
      kind: "key",
      path,
    });
    expect(removedPartOf({ type: "set", path, value: undefined })).toBeNull();
    expect(removedPartOf({ type: "duplicate", listPath: ["actions"], index: 0 })).toBeNull();
  });
});
