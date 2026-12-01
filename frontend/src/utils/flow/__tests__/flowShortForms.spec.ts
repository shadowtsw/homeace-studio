import { describe, expect, it } from "vitest";

import type { DisplayBlock, Flow } from "@/types/editor";

import { applyFlowChange } from "../flowChanges";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts: FlowTexts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value) => `${value} %`,
  offset: { none: "keiner", before: (value) => `-${value}`, after: (value) => `+${value}` },
  behaviors: {},
  titles: {
    and: "Alle davon",
    or: "Eines davon",
    not: "Keines davon",
    template: "Template",
    state_condition: "Zustand ist",
    unknown: "Unbekannter Baustein",
  },
  labels: {},
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
};

const isOn = { condition: "state", entity_id: "light.a", state: "on" };
const isOff = { condition: "state", entity_id: "light.b", state: "off" };
const TEMPLATE = "{{ is_state('light.a', 'on') }}";

const flowOf = (config: Record<string, unknown>): Flow => ({
  entityId: "automation.x",
  kind: "automation",
  config,
  entityNames: {},
  isEditable: true,
});

const displayOf = (config: Record<string, unknown>) =>
  toDisplayFlow({ flow: flowOf(config), catalog: null, texts });

const conditionOf = (condition: unknown): DisplayBlock | undefined =>
  displayOf({ conditions: [condition] }).conditions[0];

const actionOf = (action: unknown): DisplayBlock | undefined =>
  displayOf({ actions: [action] }).actions[0];

const idsOf = (block: DisplayBlock | undefined): string[] =>
  (block?.branches[0]?.blocks ?? []).map((child) => child.id);

describe("short forms of condition groups", () => {
  it.each([
    ["and", "Alle davon"],
    ["or", "Eines davon"],
    ["not", "Keines davon"],
  ])("shows %s: like its long form", (key, title) => {
    const block = conditionOf({ [key]: [isOn, isOff] });

    expect(block?.title).toBe(title);
    expect(block?.isUnknown).toBe(false);
    expect(idsOf(block)).toEqual([`conditions.0.${key}.0`, `conditions.0.${key}.1`]);
    expect(block?.branches[0]?.add).toEqual([
      { section: "condition", listPath: ["conditions", 0, key] },
    ]);
  });

  it('reads a list as the condition as "and"', () => {
    const block = conditionOf({ condition: [isOn, isOff] });

    expect(block?.title).toBe("Alle davon");
    expect(idsOf(block)).toEqual(["conditions.0.condition.0", "conditions.0.condition.1"]);
  });

  it("shows a single condition and a template in a short form", () => {
    expect(idsOf(conditionOf({ or: isOn }))).toEqual(["conditions.0.or.0"]);

    const block = conditionOf({ not: TEMPLATE });
    const [child] = block?.branches[0]?.blocks ?? [];
    expect(child?.title).toBe("Template");
    expect(child?.chips[0]?.edit?.path).toEqual(["conditions", 0, "not", 0]);
  });

  it("shows short forms inside each other, and disabled ones as disabled", () => {
    const block = conditionOf({ or: [{ and: [isOn] }, isOff], enabled: false });
    const [inner] = block?.branches[0]?.blocks ?? [];

    expect(block?.isDisabled).toBe(true);
    expect(inner?.title).toBe("Alle davon");
    expect(idsOf(inner)).toEqual(["conditions.0.or.0.and.0"]);
  });

  it("shows them in actions, too", () => {
    const block = actionOf({ or: [isOn, isOff] });

    expect(block?.section).toBe("condition");
    expect(block?.title).toBe("Eines davon");
    expect(idsOf(block)).toEqual(["actions.0.or.0", "actions.0.or.1"]);
    expect(idsOf(actionOf({ condition: [isOn] }))).toEqual(["actions.0.condition.0"]);
  });

  it("keeps what HA does not take as an unknown block", () => {
    // Two at once, and one beside a condition of its own: HA refuses both
    expect(conditionOf({ and: [isOn], or: [isOff] })?.isUnknown).toBe(true);
    expect(conditionOf({ condition: "device", and: [isOn] })?.isUnknown).toBe(true);
    expect(conditionOf({ and: [isOn], conditions: [isOff] })?.isUnknown).toBe(true);
  });

  it("leaves the long form as it was", () => {
    const block = conditionOf({ condition: "or", conditions: [isOn, isOff] });

    expect(idsOf(block)).toEqual(["conditions.0.conditions.0", "conditions.0.conditions.1"]);
  });
});

describe("a template as the condition of an action", () => {
  it("shows and edits it where it is", () => {
    const block = actionOf({ condition: TEMPLATE });

    expect(block?.title).toBe("Template");
    expect(block?.chips[0]?.text).toBe(TEMPLATE);
    expect(block?.chips[0]?.edit).toMatchObject({
      path: ["actions", 0, "condition"],
      editor: { type: "template" },
      isRemovable: false,
    });
  });

  it("is nothing HA takes among the conditions", () => {
    expect(conditionOf({ condition: TEMPLATE })?.isUnknown).toBe(true);
  });
});

describe("changing short forms", () => {
  const change = (
    config: Record<string, unknown>,
    ...changes: Parameters<typeof applyFlowChange>[0]["change"][]
  ) =>
    changes.reduce((current, item) => applyFlowChange({ config: current, change: item }), config);

  it("changes one value and keeps the notation", () => {
    const config = { conditions: [{ alias: "x", or: [isOn, isOff] }] };
    const path = ["conditions", 0, "or", 1, "state"];

    expect(change(config, { type: "set", path, value: "on" })).toEqual({
      conditions: [{ alias: "x", or: [isOn, { ...isOff, state: "on" }] }],
    });
  });

  it("keeps a single condition single until something is added", () => {
    const config = { conditions: [{ and: isOn }] };
    const path = ["conditions", 0, "and", 0, "state"];
    const listPath = ["conditions", 0, "and"];

    expect(change(config, { type: "set", path, value: "off" })).toEqual({
      conditions: [{ and: { ...isOn, state: "off" } }],
    });
    expect(change(config, { type: "toggle", listPath, index: 0 })).toEqual({
      conditions: [{ and: { ...isOn, enabled: false } }],
    });
    expect(change(config, { type: "insert", listPath, item: isOff })).toEqual({
      conditions: [{ and: [isOn, isOff] }],
    });
  });

  it("keeps a single template a text", () => {
    const config = { conditions: [{ not: TEMPLATE }] };
    const path = ["conditions", 0, "not", 0];

    expect(change(config, { type: "set", path, value: "{{ false }}" })).toEqual({
      conditions: [{ not: "{{ false }}" }],
    });
  });

  it("changes a list as the condition where it is", () => {
    const config = { actions: [{ condition: [isOn, isOff] }] };
    const listPath = ["actions", 0, "condition"];

    expect(change(config, { type: "move", listPath, from: 1, to: 0 })).toEqual({
      actions: [{ condition: [isOff, isOn] }],
    });
  });
});
