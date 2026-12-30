import { describe, expect, it } from "vitest";

import type { BlockChip, DisplayBlock, DisplayFlow, EntityOption } from "@/types/editor";

import { hasOptionChips, markUnknownOptions } from "../markUnknownOptions";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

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

  it("marks nothing at an own script: it takes any value, only an action of HA checks it", () => {
    const field = {
      name: "Phase",
      description: null,
      required: false,
      selector: { state: { entity_id: "input_select.phase" } },
    };
    const entry = { name: "x", description: null, target: null, fields: { phase: field } };
    const gapsOf = (action: string) => {
      const flow = toDisplayFlow({
        flow: {
          entityId: "automation.x",
          kind: "automation",
          config: { actions: [{ action, data: { phase: "party" } }] },
          entityNames: {},
          isEditable: true,
        },
        catalog: {
          triggers: {},
          conditions: {},
          actions: { "script.gute_nacht": entry, "notify.phase": entry },
        },
        texts: { titles: {}, labels: {}, choices: {}, variants: {} } as unknown as FlowTexts,
      });
      const [step] = markUnknownOptions({ flow, entities, stateText }).actions;
      return step?.chips.flatMap((item) => (item.optionGap ? [item.optionGap.value] : []));
    };

    expect(gapsOf("notify.phase")).toEqual(["party"]);
    expect(gapsOf("script.gute_nacht")).toEqual([]);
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
