import { describe, expect, it } from "vitest";
import { reactive } from "vue";

import type { ConfigPath, DisplayBlock, Flow } from "@/types/editor";
import { applyStepChange } from "@/utils/blueprints/slotSteps";

import { deviceHintKey } from "../deviceHint";
import { planEventCheck } from "../eventChecks";
import { applyFlowChange } from "../flowChanges";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";
import { triggerIdOptions } from "../triggerIdChoices";

type Config = Record<string, unknown>;

const texts = {
  titles: { trigger: "Ausgelöst durch", state: "Zustand ändert sich" },
  labels: { id: "ID", to: "zu", until: "bis" },
  choices: {},
  variants: {},
  entity: "Entität",
  triggerIds: {
    quoted: (text: string) => `„${text}“`,
    none: (id: string) => `Kein Auslöser hat die ID „${id}“`,
    follow: (count: number) => `${count} ziehen mit`,
    usedBy: (count: number) => `von ${count} benutzt`,
    formulaKeeps: (ids: string[]) => `Formel behält ${ids.join(", ")}`,
    inDefaults: (places: string[]) => `Vorgabe von ${places.join(", ")}`,
  },
} as unknown as FlowTexts;

const display = (config: Config) => {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog: null, texts });
};
const state = (to: string, extra: Config = {}) => ({
  trigger: "state",
  entity_id: "binary_sensor.flur",
  to,
  ...extra,
});
const asks = (id: unknown) => ({ condition: "trigger", id });
const duplicated = (config: Config, listPath: ConfigPath, index: number) =>
  applyFlowChange({ config, change: { type: "duplicate", listPath, index } });

/** The copy of a trigger has no ID (Session 108, finding 3, owner 18.12.). */
describe("duplicating a trigger", () => {
  it("gives the copy no ID; the original and its conditions stay as they are", () => {
    const config = reactive({
      triggers: [state("on", { id: "an" }), state("off")],
      conditions: [asks("an")],
    });
    const after = duplicated(config, ["triggers"], 0);

    expect(after.triggers).toEqual([state("on", { id: "an" }), state("on"), state("off")]);
    expect(after.conditions).toEqual([asks("an")]);
    expect(config.triggers).toHaveLength(2);
    // Picked in "Ausgelöst durch" later, the copy gets an ID of its own
    const texts = {
      has: (id: string) => id,
      gets: (id: string) => `neu: ${id}`,
      disabled: "aus",
      place: "",
    };
    expect(triggerIdOptions({ flow: display(after), texts }).map((line) => line.sub)).toEqual([
      "an",
      "neu: binary_sensor.flur · on",
      "neu: binary_sensor.flur · off",
    ]);
  });

  it("does so in the old way of writing, in a list of triggers, and for a whole such list", () => {
    const own = state("on", { id: "an" });

    expect(duplicated({ trigger: own }, ["trigger"], 0).trigger).toEqual([own, state("on")]);
    expect(
      duplicated({ triggers: [{ triggers: [own] }] }, ["triggers", 0, "triggers"], 0).triggers,
    ).toEqual([{ triggers: [own, state("on")] }]);
    expect(duplicated({ triggers: [{ triggers: [own, own] }] }, ["triggers"], 0).triggers).toEqual([
      { triggers: [own, own] },
      { triggers: [state("on"), state("on")] },
    ]);
    expect(duplicated({ triggers: [{ triggers: own }] }, ["triggers"], 0).triggers).toEqual([
      { triggers: own },
      { triggers: state("on") },
    ]);
  });

  it("does so among the own triggers of a blueprint's place", () => {
    expect(
      applyStepChange({
        listKey: "triggers",
        value: [state("on", { id: "an" })],
        change: { type: "duplicate", listPath: ["triggers"], index: 0 },
      }),
    ).toEqual([state("on", { id: "an" }), state("on")]);
  });

  it("copies everything else as it is: conditions that ask, and the triggers of „Warten bis“", () => {
    const wait = { wait_for_trigger: [state("on", { id: "an" })] };
    const config = { conditions: [asks("an")], actions: [wait] };

    expect(duplicated(config, ["conditions"], 0).conditions).toEqual([asks("an"), asks("an")]);
    expect(duplicated(config, ["actions"], 0).actions).toEqual([wait, wait]);
    expect(duplicated(config, ["actions", 0, "wait_for_trigger"], 0).actions).toEqual([
      { wait_for_trigger: [state("on", { id: "an" }), state("on", { id: "an" })] },
    ]);
  });

  it("leaves „Taste prüfen“ working: the copy gets its own ID once it stands for another event", () => {
    const DIMMER = "event.dimmer";
    const received = (type: string, extra: Config = {}) => ({
      trigger: "event.received",
      target: { entity_id: DIMMER },
      options: { event_type: [type] },
      ...extra,
    });
    const after = duplicated(
      { triggers: [received("press", { id: "Dimmer · press" })], actions: [] },
      ["triggers"],
      0,
    );
    const check = (config: Config, eventType: string) => {
      const plan = planEventCheck({
        flow: display(config),
        entityId: DIMMER,
        eventType,
        check: { kind: "combo", combo: { button: "up" } },
        name: "Dimmer",
      });
      return plan.kind === "changes" ? plan.changes : [];
    };

    // Still the same event: the check asks for the original's ID, as before
    expect(check(after, "press")).toEqual([
      expect.objectContaining({ type: "insert", listPath: ["actions"] }),
    ]);
    const other = applyFlowChange({
      config: after,
      change: { type: "set", path: ["triggers", 1, "options", "event_type"], value: ["hold"] },
    });
    expect(check(other, "hold")[0]).toEqual({
      type: "set",
      path: ["triggers", 1, "id"],
      value: "Dimmer · hold",
    });
  });
});

/** A device trigger is changed in HA, its ID is given here (Leitstand, 18.12.). */
describe("the line under a device block", () => {
  const device = { device_id: "dev", domain: "light", type: "turned_on" };
  const deviceTrigger = { trigger: "device", ...device };
  const hintOf = (block: DisplayBlock | undefined) => block && deviceHintKey(block);

  it("names the ID only for a trigger that can be given one", () => {
    const { triggers, conditions, actions } = display({
      triggers: [deviceTrigger, { ...deviceTrigger, id: "an" }, { triggers: [deviceTrigger] }],
      conditions: [{ condition: "device", ...device, type: "is_on" }],
      actions: [
        { device_id: "dev", domain: "light", type: "turn_on" },
        { wait_for_trigger: [deviceTrigger] },
      ],
    });
    const blocks = [
      triggers[0],
      triggers[1],
      triggers[2]?.branches[0]?.blocks[0],
      conditions[0],
      actions[0],
      actions[1]?.branches[0]?.blocks[0],
    ];

    expect(blocks.map((block) => block?.readOnly)).toEqual(Array(6).fill("device"));
    expect(blocks.map(hintOf)).toEqual([
      "flow.deviceTriggerHint",
      "flow.deviceTriggerHint",
      "flow.deviceTriggerHint",
      "flow.deviceHint",
      "flow.deviceHint",
      "flow.deviceHint",
    ]);
  });
});
