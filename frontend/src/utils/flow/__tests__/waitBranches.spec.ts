import { describe, expect, it } from "vitest";

import de from "@/locales/de";
import type { ConfigPath, DisplayBlock, Flow, FlowChange } from "@/types/editor";

import { dropTargets } from "../dropTargets";
import { applyFlowChange } from "../flowChanges";
import { foldSummary } from "../foldSummary";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts = {
  ...de.flow.units,
  yes: "ja",
  no: "nein",
  locale: "de",
  percent: (value: string) => `${value} %`,
  offset: { none: "keiner", before: (value: string) => value, after: (value: string) => value },
  behaviors: {},
  titles: de.flow.titles,
  labels: de.flow.labels,
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
} as unknown as FlowTexts;

const DOOR = { trigger: "state", entity_id: "binary_sensor.door", to: "off" };
const OFF = { action: "light.turn_off", target: { entity_id: "light.a" } };
const NOTIFY = { action: "notify.phone", data: { message: "Tür offen" } };
/** The wait of HA 2027.1 with both lists. */
const WAIT = {
  wait_for_trigger: [DOOR],
  timeout: "00:05:00",
  on_complete: [OFF],
  on_timeout: [NOTIFY, { delay: 5 }],
};

function display(actions: unknown[]) {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config: { actions },
    entityNames: { "light.a": "Lampe", "binary_sensor.door": "Haustür" },
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog: null, texts });
}
const blockOf = (action: unknown): DisplayBlock => display([action]).actions[0]!;
const labels = (block: DisplayBlock) => block.branches.map((branch) => branch.label);
const ids = (block: DisplayBlock) =>
  block.branches.map((branch) => branch.blocks.map((item) => item.id));

describe("the lists of a wait (HA 2027.1)", () => {
  it("shows both after what it waits for, with the places of their steps", () => {
    const block = blockOf(WAIT);

    expect(labels(block)).toEqual(["bis", "Eingetreten", "Zeit abgelaufen"]);
    expect(ids(block)).toEqual([
      ["actions.0.wait_for_trigger.0"],
      ["actions.0.on_complete.0"],
      ["actions.0.on_timeout.0", "actions.0.on_timeout.1"],
    ]);
    expect(block.branches[2]?.add).toEqual([
      { section: "action", listPath: ["actions", 0, "on_timeout"] },
    ]);
    expect(block.branches[2]?.blocks[1]?.position).toEqual({
      listPath: ["actions", 0, "on_timeout"],
      index: 1,
      count: 2,
    });
  });

  it("shows them at a wait for a template too, in this order however the file has them", () => {
    const block = blockOf({
      on_timeout: [NOTIFY],
      on_complete: [OFF],
      wait_template: "{{ is_state('light.a', 'on') }}",
      timeout: 5,
    });

    expect(labels(block)).toEqual(["Eingetreten", "Zeit abgelaufen"]);
  });

  it("shows an empty list and a single step without a list", () => {
    const block = blockOf({ ...WAIT, on_complete: OFF, on_timeout: [] });

    expect(labels(block)).toEqual(["bis", "Eingetreten", "Zeit abgelaufen"]);
    expect(ids(block).slice(1)).toEqual([["actions.0.on_complete.0"], []]);
  });

  it("offers none that is not there: older HA versions refuse them", () => {
    const { on_complete: _complete, on_timeout: _timeout, ...plain } = WAIT;

    expect(labels(blockOf(plain))).toEqual(["bis"]);
    expect(labels(blockOf({ ...plain, on_timeout: [NOTIFY] }))).toEqual(["bis", "Zeit abgelaufen"]);
    expect(blockOf(plain).branchAdds).toBeUndefined();
  });

  it("takes dropped entities and moved steps in both", () => {
    const targets = dropTargets(display([WAIT])).filter((target) => target.depth > 0);

    expect(targets.map((target) => [target.key, target.branch?.label])).toEqual([
      ["trigger:actions.0.wait_for_trigger", "bis"],
      ["action:actions.0.on_complete", "Eingetreten"],
      ["action:actions.0.on_timeout", "Zeit abgelaufen"],
    ]);
  });

  it("says folded what it waits for, not a step that may be the one after the time ran out", () => {
    const { on_complete: _complete, ...timeoutOnly } = WAIT;
    const { condition, first, more } = foldSummary(blockOf(timeoutOnly));

    expect(condition).toBeNull();
    expect(first).toContain("Haustür");
    expect(more).toBe(2);
  });

  it("says folded the template it waits for", () => {
    const wait = { wait_template: "{{ is_open }}", timeout: 5, on_timeout: [NOTIFY] };

    expect(foldSummary(blockOf(wait))).toEqual({
      condition: null,
      first: "{{ is_open }}",
      more: 1,
    });
  });
});

describe("saving a wait with its lists", () => {
  const change = (config: Record<string, unknown>, step: FlowChange) =>
    applyFlowChange({ config, change: step });
  const actions: ConfigPath = ["actions"];

  it("keeps both when something else at the block changes", () => {
    const [timeout] = blockOf(WAIT).chips.filter((chip) => chip.edit?.path.at(-1) === "timeout");
    const path = timeout?.edit?.path ?? [];

    expect(change({ actions: [WAIT] }, { type: "set", path, value: "00:10:00" })).toEqual({
      actions: [{ ...WAIT, timeout: "00:10:00" }],
    });
    expect(
      change({ actions: [WAIT] }, { type: "toggle", listPath: actions, index: 0 }).actions,
    ).toEqual([{ ...WAIT, enabled: false }]);
  });

  it("keeps both when the block is moved or duplicated", () => {
    expect(
      change({ actions: [WAIT, OFF] }, { type: "move", listPath: actions, from: 0, to: 1 }),
    ).toEqual({ actions: [OFF, WAIT] });
    expect(change({ actions: [WAIT] }, { type: "duplicate", listPath: actions, index: 0 })).toEqual(
      { actions: [WAIT, WAIT] },
    );
  });

  it("moves, removes and adds steps inside, and keeps an emptied list", () => {
    const inTimeout: ConfigPath = ["actions", 0, "on_timeout"];
    const inComplete: ConfigPath = ["actions", 0, "on_complete"];
    const moved = change(
      { actions: [WAIT] },
      {
        type: "moveTo",
        from: { listPath: inTimeout, index: 0 },
        to: { listPath: inComplete, index: 0 },
      },
    );

    expect(moved).toEqual({
      actions: [{ ...WAIT, on_complete: [NOTIFY, OFF], on_timeout: [{ delay: 5 }] }],
    });
    const emptied = change(moved, { type: "remove", listPath: inTimeout, index: 0 });
    expect(emptied).toMatchObject({ actions: [{ on_timeout: [] }] });
    expect(change(emptied, { type: "insert", listPath: inTimeout, item: OFF })).toMatchObject({
      actions: [{ on_timeout: [OFF] }],
    });
  });
});
