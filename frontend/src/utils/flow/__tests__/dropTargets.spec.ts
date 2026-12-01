import { describe, expect, it } from "vitest";

import type { DisplayBlock, DisplayFlow } from "@/types/editor";

import { branchesOf, dropTargets, listsInside, nextBlockId } from "../dropTargets";

function block(id: string, overrides: Partial<DisplayBlock> = {}): DisplayBlock {
  return {
    id,
    section: "action",
    icon: "",
    title: id,
    chips: [],
    branches: [],
    position: { listPath: [], index: 0, count: 1 },
    isDisabled: false,
    defaults: [],
    addable: [],
    isUnknown: false,
    raw: {},
    ...overrides,
  };
}

// Dann: Wenn "Lawn moisture unter 20" → dann: Warte 30 min / sonst: (empty); then "Ventil schließen"
const condition = block("actions.0.if.0", {
  section: "condition",
  position: { listPath: ["actions", 0, "if"], index: 0, count: 1 },
  chips: [
    { kind: "entity", text: "Lawn moisture" },
    { kind: "value", label: "unter", text: "20" },
  ],
});
const ifBlock = block("actions.0", {
  title: "Wenn / Dann",
  branches: [
    {
      label: "Wenn",
      blocks: [condition],
      add: [{ section: "condition", listPath: ["actions", 0, "if"] }],
    },
    {
      label: "Dann",
      blocks: [
        block("actions.0.then.0", {
          position: { listPath: ["actions", 0, "then"], index: 0, count: 1 },
        }),
      ],
      add: [{ section: "action", listPath: ["actions", 0, "then"] }],
    },
    { label: "Sonst", blocks: [], add: [{ section: "action", listPath: ["actions", 0, "else"] }] },
  ],
});
const flow: DisplayFlow = {
  mode: "single",
  triggers: [],
  conditions: [],
  actions: [ifBlock, block("actions.1")],
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
};

describe("drop targets of a flow", () => {
  it("lists the sections, and every list inside them, also the conditions of a Wenn", () => {
    const keys = dropTargets(flow).map((target) => target.key);

    expect(keys).toEqual([
      "trigger:triggers",
      "condition:conditions",
      "action:actions",
      "condition:actions.0.if",
      "action:actions.0.then",
      "action:actions.0.else",
    ]);
  });

  it("tells the branches of a section from lists of another kind inside it", () => {
    const targets = dropTargets(flow);
    const keys = (list: { key: string }[]): string[] => list.map((target) => target.key);

    expect(keys(branchesOf({ targets, root: "action" }))).toEqual([
      "action:actions.0.then",
      "action:actions.0.else",
    ]);
    expect(keys(listsInside({ targets, root: "action" }))).toEqual(["condition:actions.0.if"]);
    expect(listsInside({ targets, root: "condition" })).toEqual([]);
    expect(listsInside({ targets, root: "action" })[0]).toMatchObject({
      root: "action",
      section: "condition",
      branch: { label: "Wenn", context: "Lawn moisture unter 20" },
    });
  });

  it("names an option by its own conditions, not by its actions or another option's", () => {
    const option = (index: number, text: string) => {
      const path = (name: string) => ["actions", 0, "choose", index, name];
      return {
        label: `Option ${index + 1}`,
        blocks: [
          block(`c${index}`, {
            section: "condition",
            chips: [{ kind: "entity", text }],
            position: { listPath: path("conditions"), index: 0, count: 1 },
          }),
          block(`a${index}`, {
            chips: [{ kind: "value", text: "2 s" }],
            position: { listPath: path("sequence"), index: 0, count: 1 },
          }),
        ],
        add: [
          { section: "condition" as const, listPath: path("conditions") },
          { section: "action" as const, listPath: path("sequence") },
        ],
      };
    };
    const choose = block("actions.0", {
      title: "Auswählen",
      branches: [
        option(0, "Morgens"),
        option(1, "Abends"),
        {
          label: "Sonst",
          blocks: [],
          add: [{ section: "action", listPath: ["actions", 0, "default"] }],
        },
      ],
    });
    const contexts = branchesOf({
      targets: dropTargets({ ...flow, actions: [choose] }),
      root: "action",
    }).map(({ branch }) => [branch?.label, branch?.context]);

    expect(contexts).toEqual([
      ["Option 1", "Morgens"],
      ["Option 2", "Abends"],
      ["Sonst", "Auswählen"],
    ]);
  });

  it("counts each list of a choose option on its own", () => {
    const listPath = (name: string) => ["actions", 0, "choose", 0, name];
    const option = block("actions.0", {
      title: "Auswählen",
      branches: [
        {
          label: "Option 1",
          blocks: [
            block("c", { position: { listPath: listPath("conditions"), index: 0, count: 1 } }),
            block("a", { position: { listPath: listPath("sequence"), index: 0, count: 2 } }),
            block("b", { position: { listPath: listPath("sequence"), index: 1, count: 2 } }),
          ],
          add: [
            { section: "condition", listPath: listPath("conditions") },
            { section: "action", listPath: listPath("sequence") },
          ],
        },
      ],
    });
    const targets = dropTargets({ ...flow, actions: [option] });

    expect(targets.slice(-2).map(nextBlockId)).toEqual([
      "actions.0.choose.0.conditions.1",
      "actions.0.choose.0.sequence.2",
    ]);
  });

  it("knows a script's only list as its actions", () => {
    const sequence = { section: "action" as const, listPath: ["sequence"] };
    const script: DisplayFlow = {
      ...flow,
      add: { triggers: sequence, conditions: sequence, actions: sequence },
    };
    const targets = dropTargets(script);

    expect(targets.map(({ root, key }) => [root, key])).toEqual([
      ["action", "action:sequence"],
      ["action", "condition:actions.0.if"],
      ["action", "action:actions.0.then"],
      ["action", "action:actions.0.else"],
    ]);
  });

  it("names a group without a label by its title", () => {
    const group = block("conditions.0", {
      section: "condition",
      title: "Eine davon",
      branches: [
        {
          label: "",
          blocks: [],
          add: [{ section: "condition", listPath: ["conditions", 0, "conditions"] }],
        },
      ],
    });
    const [target] = branchesOf({
      targets: dropTargets({ ...flow, conditions: [group] }),
      root: "condition",
    });

    expect(target?.branch?.label).toBe("Eine davon");
  });

  it("names a branch by its condition, so 'Dann' of a Wenn is not the section 'Dann'", () => {
    const [then] = branchesOf({ targets: dropTargets(flow), root: "action" });

    expect(then?.branch).toEqual({ label: "Dann", context: "Lawn moisture unter 20" });
    expect(branchesOf({ targets: dropTargets(flow), root: "trigger" })).toEqual([]);
  });

  it("knows the id the new block gets at the end of its list", () => {
    const targets = dropTargets(flow);

    expect(nextBlockId(targets.find((target) => target.key === "action:actions")!)).toBe(
      "actions.2",
    );
    expect(nextBlockId(targets.find((target) => target.key === "action:actions.0.then")!)).toBe(
      "actions.0.then.1",
    );
  });
});
