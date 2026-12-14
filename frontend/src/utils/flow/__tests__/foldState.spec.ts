import { describe, expect, it } from "vitest";

import type { BlockChip, BlockSection, DisplayBlock, DisplayBranch } from "@/types/editor";

import {
  blocksAround,
  foldedReachedBy,
  foldMarks,
  foldSummary,
  remapFolded,
  shortText,
} from "../foldState";

function block({
  id,
  section = "action",
  title,
  chips = [],
  branches = [],
  description,
}: {
  id: string;
  section?: BlockSection;
  title: string;
  chips?: BlockChip[];
  branches?: DisplayBranch[];
  description?: string;
}): DisplayBlock {
  return {
    id,
    section,
    icon: "mdi-x",
    title,
    chips,
    defaults: [],
    branches,
    position: { listPath: [], index: 0, count: 1 },
    isDisabled: false,
    addable: [],
    isUnknown: false,
    raw: {},
    ...(description ? { description } : {}),
  };
}

const branch = (blocks: DisplayBlock[]): DisplayBranch => ({ label: "", blocks, add: [] });

/** "Wenn / Dann" of the SOMRIG automation: one condition, then three steps. */
const ifThen = block({
  id: "actions.0",
  title: "Wenn / Dann",
  branches: [
    branch([
      block({
        id: "actions.0.if.0",
        section: "condition",
        title: "Zustand ist",
        chips: [{ kind: "value", label: "Ereignistyp", text: "1_short_release" }],
      }),
    ]),
    branch([
      block({ id: "actions.0.then.0", title: "Script-Arbeitszimmer-Licht-hell" }),
      block({ id: "actions.0.then.1", title: "Warten" }),
      block({
        id: "actions.0.then.2",
        title: "Parallel",
        branches: [branch([block({ id: "actions.0.then.2.parallel.0", title: "Licht" })])],
      }),
    ]),
  ],
});

describe("remapFolded", () => {
  it("keeps a folded block folded where it moves, and the ones it passes", () => {
    const ids = new Set(["actions.1", "actions.1.then.0", "actions.3"]);

    const moved = remapFolded({
      ids,
      change: { type: "move", listPath: ["actions"], from: 1, to: 0 },
    });

    expect([...moved].sort()).toEqual(["actions.0", "actions.0.then.0", "actions.3"]);
    const down = remapFolded({
      ids: new Set(["actions.0", "actions.1"]),
      change: { type: "move", listPath: ["actions"], from: 0, to: 1 },
    });
    expect([...down].sort()).toEqual(["actions.0", "actions.1"]);
  });

  it("forgets a removed block and moves those below it up", () => {
    const next = remapFolded({
      ids: new Set(["actions.0", "actions.1", "actions.2.then.0"]),
      change: { type: "remove", listPath: ["actions"], index: 1 },
    });

    expect([...next].sort()).toEqual(["actions.0", "actions.1.then.0"]);
  });

  it("folds a duplicate like its original, below it", () => {
    const next = remapFolded({
      ids: new Set(["actions.0.then.1", "actions.0.then.2"]),
      change: { type: "duplicate", listPath: ["actions", 0, "then"], index: 1 },
    });

    expect([...next].sort()).toEqual(["actions.0.then.1", "actions.0.then.2", "actions.0.then.3"]);
  });

  it("leaves everything as it is for changes that move nothing", () => {
    const ids = new Set(["actions.0"]);
    const next = remapFolded({ ids, change: { type: "set", path: ["mode"], value: "single" } });

    expect([...next]).toEqual(["actions.0"]);
    expect(next).not.toBe(ids);
  });

  it("does not take a longer index for the same one (actions.1 vs actions.10)", () => {
    const next = remapFolded({
      ids: new Set(["actions.10"]),
      change: { type: "remove", listPath: ["actions"], index: 1 },
    });

    expect([...next]).toEqual(["actions.9"]);
  });
});

describe("foldSummary", () => {
  it("names the condition, the first step and how many more are folded away", () => {
    expect(foldSummary(ifThen)).toEqual({
      condition: "Zustand ist Ereignistyp 1_short_release",
      first: "Script-Arbeitszimmer-Licht-hell",
      more: 3,
    });
  });

  it("uses the user's descriptions where there are some", () => {
    const described: DisplayBlock = {
      ...ifThen,
      branches: [
        branch([{ ...ifThen.branches[0]!.blocks[0]!, description: "Taste 1 kurz" }]),
        branch([{ ...ifThen.branches[1]!.blocks[0]!, description: "Licht hell" }]),
      ],
    };

    expect(foldSummary(described)).toEqual({
      condition: "Taste 1 kurz",
      first: "Licht hell",
      more: 0,
    });
  });

  it("takes the first block where no actions are inside (a group of conditions)", () => {
    const or = block({
      id: "conditions.0",
      section: "condition",
      title: "Oder",
      branches: [
        branch([
          block({ id: "conditions.0.conditions.0", section: "condition", title: "A" }),
          block({ id: "conditions.0.conditions.1", section: "condition", title: "B" }),
        ]),
      ],
    });

    expect(foldSummary(or)).toEqual({ condition: null, first: "A", more: 1 });
  });

  it("says nothing is inside when the branches are empty", () => {
    const empty = block({ id: "actions.0", title: "Parallel", branches: [branch([])] });

    expect(foldSummary(empty)).toEqual({ condition: null, first: null, more: 0 });
  });
});

describe("shortText", () => {
  it("is the description, else the title with the chips and their labels", () => {
    const chips: BlockChip[] = [
      { kind: "entity", text: "Flur" },
      { kind: "value", label: "für", text: "5 min" },
    ];

    expect(shortText(block({ id: "a.0", title: "Licht an", chips }))).toBe(
      "Licht an Flur für 5 min",
    );
    expect(shortText(block({ id: "a.0", title: "Licht an", chips, description: "Abends" }))).toBe(
      "Abends",
    );
  });
});

describe("foldMarks", () => {
  it("finds a value missing or an entity gone at any depth", () => {
    const deep = block({
      id: "actions.0",
      title: "Wenn / Dann",
      branches: [
        branch([
          block({
            id: "actions.0.then.0",
            title: "Parallel",
            branches: [
              branch([
                block({
                  id: "actions.0.then.0.parallel.0",
                  title: "Licht",
                  chips: [{ kind: "entity", text: "Entität", isMissing: true }],
                }),
              ]),
            ],
          }),
        ]),
      ],
    });

    expect(foldMarks(deep)).toEqual({ hasMissing: true, hasGone: false });
    expect(foldMarks(ifThen)).toEqual({ hasMissing: false, hasGone: false });
  });
});

describe("foldedReachedBy and blocksAround", () => {
  it("opens the folded blocks a shown run went into", () => {
    const reached = foldedReachedBy({
      blocks: [ifThen],
      folded: new Set(["actions.0", "actions.0.then.2"]),
      ran: (id) => id === "actions.0.then.0",
    });

    expect(reached).toEqual(["actions.0"]);
  });

  it("lists the blocks around a place from the outside in", () => {
    expect(blocksAround({ blocks: [ifThen], id: "actions.0.then.2.parallel.0" })).toEqual([
      "actions.0",
      "actions.0.then.2",
    ]);
    expect(blocksAround({ blocks: [ifThen], id: "nowhere" })).toEqual([]);
  });
});
