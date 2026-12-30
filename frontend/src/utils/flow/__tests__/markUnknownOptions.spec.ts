import { describe, expect, it } from "vitest";

import type { BlockChip, DisplayBlock, DisplayFlow, EntityOption } from "@/types/editor";

import { hasOptionChips, markUnknownOptions } from "../markUnknownOptions";

const entities = [
  { entityId: "input_select.phase", name: "Tagesphase", options: ["wach"] },
] as EntityOption[];

const chip = (value: string, rest: Partial<BlockChip> = {}): BlockChip => ({
  kind: "value",
  text: value,
  edit: {
    path: ["actions", 0, "data", "option"],
    title: "Option",
    editor: {
      type: "values",
      stateOf: { entityIds: ["input_select.phase"] },
      isOwnOnly: true,
      isSingle: true,
    },
    value,
    isRemovable: false,
  },
  ...rest,
});

const block = (chips: BlockChip[], inner: DisplayBlock[] = []): DisplayBlock => ({
  id: "actions.0",
  section: "action",
  icon: "",
  title: "",
  chips,
  defaults: [],
  branches: inner.length > 0 ? [{ label: "dann", blocks: inner, add: [] }] : [],
  position: { listPath: ["actions"], index: 0, count: 1 },
  isDisabled: false,
  addable: [],
  isUnknown: false,
  raw: {},
});

const flowOf = (blocks: DisplayBlock[]): DisplayFlow => ({
  mode: "single",
  triggers: [],
  conditions: [],
  actions: blocks,
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
});

const stateText = ({ state }: { state: string }) => state;

describe("markUnknownOptions", () => {
  it("marks a value the target does not have, also inside a branch", () => {
    const flow = flowOf([block([chip("wach")], [block([chip("abend")])])]);
    const [outer] = markUnknownOptions({ flow, entities, stateText }).actions;

    expect(outer?.chips[0]?.optionGap).toBeUndefined();
    expect(outer?.branches[0]?.blocks[0]?.chips[0]?.optionGap).toEqual({
      value: "abend",
      name: "Tagesphase",
    });
  });

  it("leaves a place of an ingredient and a flow without entities alone", () => {
    const flow = flowOf([block([chip("abend", { input: "phase" })])]);

    expect(hasOptionChips(flow)).toBe(false);
    const [marked] = markUnknownOptions({ flow, entities, stateText }).actions;
    expect(marked?.chips[0]?.optionGap).toBeUndefined();
    const plain = flowOf([block([chip("abend")])]);
    expect(hasOptionChips(plain)).toBe(true);
    expect(markUnknownOptions({ flow: plain, entities: [], stateText })).toBe(plain);
  });
});
