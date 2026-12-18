import { describe, expect, it } from "vitest";

import type { Run, RunStep } from "@/services/tracesService";
import type { DisplayFlow, Flow } from "@/types/editor";
import { runStatesFor } from "@/utils/runs/runStates";

import { blockTypes } from "../blockTypes";
import { dropTargets } from "../dropTargets";
import { flatTriggers } from "../flatTriggers";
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
  titles: { event: "Ereignis", trigger_list: "Liste", unknown: "Unbekannter Baustein" },
  labels: { event_type: "Ereignistyp", id: "ID", until: "bis" },
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
};

const event = (type: string, extra: Record<string, unknown> = {}) => ({
  trigger: "event",
  event_type: type,
  ...extra,
});

const displayOf = (config: Record<string, unknown>): DisplayFlow => {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: null, texts });
};

const NESTED = [event("a"), { triggers: [event("b", { id: "own" }), event("c")] }, event("d")];

describe("a list of triggers", () => {
  it("shows its triggers as a branch", () => {
    const [, list] = displayOf({ triggers: NESTED }).triggers;

    expect(list?.title).toBe("Liste");
    expect(list?.isUnknown).toBe(false);
    expect(list?.branches[0]?.blocks.map((block) => block.id)).toEqual([
      "triggers.1.triggers.0",
      "triggers.1.triggers.1",
    ]);
    expect(list?.branches[0]?.add).toEqual([
      { section: "trigger", listPath: ["triggers", 1, "triggers"] },
    ]);
    expect(list?.branches[0]?.blocks[0]?.chips[0]?.edit?.path).toEqual([
      "triggers",
      1,
      "triggers",
      0,
      "event_type",
    ]);
  });

  it("may hold a single trigger instead of a list", () => {
    const [list] = displayOf({ triggers: [{ triggers: event("a") }] }).triggers;

    expect(list?.branches[0]?.blocks.map((block) => block.id)).toEqual(["triggers.0.triggers.0"]);
  });

  it("is also what a wait can wait for", () => {
    const [wait] = displayOf({
      actions: [{ wait_for_trigger: [{ triggers: [event("a")] }] }],
    }).actions;
    const [list] = wait?.branches[0]?.blocks ?? [];

    expect(list?.title).toBe("Liste");
    expect(list?.branches[0]?.blocks[0]?.id).toBe("actions.0.wait_for_trigger.0.triggers.0");
  });

  it("cannot be disabled: HA takes nothing beside the list", () => {
    const [list] = displayOf({ triggers: [{ triggers: [event("a")] }] }).triggers;

    expect(list?.isAlwaysOn).toBe(true);
    expect(list?.branches[0]?.blocks[0]?.isAlwaysOn).toBeUndefined();
  });

  it("takes no description: HA keeps only its one key (Fund 17)", () => {
    const [list] = displayOf({
      triggers: [{ triggers: [event("a", { alias: "Taste" })] }],
    }).triggers;

    expect(list?.isWithoutDescription).toBe(true);
    expect(list?.branches[0]?.blocks[0]?.description).toBe("Taste");
    expect(list?.branches[0]?.blocks[0]?.isWithoutDescription).toBeUndefined();
  });

  it("shows HA's alias of any block as its description, the flow's name not (Fund 17)", () => {
    const display = displayOf({
      alias: "Lichtschalter",
      triggers: [event("a", { alias: " Taste 1 kurz " })],
      conditions: [
        "{{ true }}",
        { condition: "template", value_template: "{{ 1 }}", alias: "Immer" },
      ],
      // oxlint-disable-next-line unicorn/no-thenable
      actions: [{ if: [], then: [{ delay: 1, alias: "Kurz warten" }], alias: "Wenn hell" }],
    });

    expect(display.triggers[0]?.description).toBe("Taste 1 kurz");
    // The short form has no room for one: its line in the menu stands grey (0.17.0, G3)
    expect(display.conditions[0]?.isShortForm).toBe(true);
    expect(display.conditions[1]?.description).toBe("Immer");
    expect(display.actions[0]?.description).toBe("Wenn hell");
    expect(display.actions[0]?.branches[1]?.blocks[0]?.description).toBe("Kurz warten");
  });

  it("stays unknown in every form HA refuses", () => {
    const unknown = (trigger: unknown) => displayOf({ triggers: [trigger] }).triggers[0]?.isUnknown;

    expect(unknown({ triggers: [event("a")], alias: "x" })).toBe(true);
    expect(unknown({ triggers: [event("a")], enabled: false })).toBe(true);

    // A list in a list: the outer one is fine, the inner one is not
    const [list] = displayOf({ triggers: [{ triggers: [{ triggers: [event("a")] }] }] }).triggers;
    expect(list?.isUnknown).toBe(false);
    expect(list?.branches[0]?.blocks[0]?.isUnknown).toBe(true);
  });

  it("is not offered to be added, as in HA's own menu", () => {
    const keys = blockTypes({ section: "trigger", catalog: null, titles: texts.titles }).map(
      ({ key }) => key,
    );

    expect(keys).not.toContain("trigger_list");
  });

  it("takes a dropped entity as one more trigger", () => {
    const targets = dropTargets(displayOf({ triggers: NESTED }));

    expect(targets.find(({ key }) => key === "trigger:triggers.1.triggers")).toMatchObject({
      section: "trigger",
      root: "trigger",
      branch: { label: "Liste" },
      count: 2,
    });
  });

  it("gives the IDs of its triggers to 'triggered by'", () => {
    const [condition] = displayOf({
      triggers: NESTED,
      conditions: [{ condition: "trigger", id: "own" }],
    }).conditions;

    expect(condition?.chips[0]?.edit?.editor).toMatchObject({ suggestions: ["own"] });
  });

  it("keeps its form when a trigger in it changes", () => {
    const config = { triggers: [{ triggers: event("a") }] };
    const path = ["triggers", 0, "triggers", 0, "event_type"];
    const listPath = ["triggers", 0, "triggers"];

    expect(applyFlowChange({ config, change: { type: "set", path, value: "b" } })).toEqual({
      triggers: [{ triggers: event("b") }],
    });
    expect(
      applyFlowChange({ config, change: { type: "insert", listPath, item: event("b") } }),
    ).toEqual({ triggers: [{ triggers: [event("a"), event("b")] }] });
    expect(applyFlowChange({ config, change: { type: "toggle", listPath, index: 0 } })).toEqual({
      triggers: [{ triggers: { ...event("a"), enabled: false } }],
    });
  });
});

describe("runs of an automation with a list of triggers", () => {
  const step = (path: string): RunStep => ({ path, at: "", result: null, error: null });
  const runWith = (paths: string[]): Run =>
    ({ steps: paths.map(step), result: "finished", lastStep: null }) as unknown as Run;
  const flow = displayOf({ triggers: NESTED, actions: [{ wait_for_trigger: NESTED }] });

  it("counts the triggers as HA does: those in a list one after the other", () => {
    expect(flatTriggers(flow.triggers).map((block) => block.id)).toEqual([
      "triggers.0",
      "triggers.1.triggers.0",
      "triggers.1.triggers.1",
      "triggers.2",
    ]);
  });

  it.each([
    ["trigger/0", ["fired", "notFired", "notFired", "notFired", "notFired"]],
    ["trigger/1", ["notFired", "fired", "fired", "notFired", "notFired"]],
    ["trigger/2", ["notFired", "fired", "notFired", "fired", "notFired"]],
    ["trigger/3", ["notFired", "notFired", "notFired", "notFired", "fired"]],
  ])("shows which one it was: %s", (path, expected) => {
    const states = runStatesFor({ run: runWith([path, "action/0"]), flow });
    const ids = [
      "triggers.0",
      "triggers.1",
      "triggers.1.triggers.0",
      "triggers.1.triggers.1",
      "triggers.2",
    ];

    expect(ids.map((id) => states.get(id)?.status)).toEqual(expected);
  });

  it("does not take the triggers of a wait for the ones that started it", () => {
    const states = runStatesFor({ run: runWith(["trigger/1", "action/0"]), flow });

    // The wait ran without naming a trigger of its own: none of them fired (Fund 6 reads HA's
    // `result.wait.trigger`), never "fired" for the list that started the run
    expect(states.get("actions.0.wait_for_trigger.0")?.status).toBe("notFired");
    expect(states.get("actions.0.wait_for_trigger.1")?.status).toBe("notFired");
  });
});
