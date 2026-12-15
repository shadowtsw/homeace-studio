import { describe, expect, it } from "vitest";

import type { EntityOption, Flow } from "@/types/editor";

import { eventTypesAt } from "../eventCheckKinds";
import { valuesOfKey, type EventValueHistory } from "../eventValues";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const ENTITY = "event.dimmer_action";

const texts = {
  titles: { if: "Wenn / Dann", or: "Oder", wait: "Warten bis", choose: "Auswählen" },
  labels: { if: "Wenn", thenBranch: "Dann", until: "Bis", option: "Option" },
  choices: {},
  entity: "Entität",
} as unknown as FlowTexts;

const trigger = (id: string, types: string[], entityId = ENTITY) => ({
  trigger: "event.received",
  target: { entity_id: entityId },
  options: { event_type: types },
  id,
});
const check = (id: string, button: string) => ({
  if: [
    { condition: "trigger", id },
    { condition: "state", entity_id: ENTITY, attribute: "button", state: button },
  ],
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
});

function display(config: Record<string, unknown>) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: null, texts });
}

describe("the kinds a value of a condition is checked for (0.17.0, Fund 29)", () => {
  const flow = display({
    triggers: [trigger("Press", ["press"]), trigger("Hold", ["hold"])],
    conditions: [{ condition: "state", entity_id: ENTITY, attribute: "button", state: "on" }],
    actions: [check("Press", "on"), check("Hold", "off"), { delay: 1 }],
  });

  it("are the kinds of the trigger the Wenn / Dann asks for (a duplicate asks the same)", () => {
    expect(
      eventTypesAt({ flow, path: ["actions", 0, "if", 1, "state"], entityId: ENTITY }),
    ).toEqual(["press"]);
    expect(
      eventTypesAt({ flow, path: ["actions", 1, "if", 1, "state"], entityId: ENTITY }),
    ).toEqual(["hold"]);
  });

  it("are unknown (any kind) where nothing asks for a trigger, or for another entity", () => {
    expect(eventTypesAt({ flow, path: ["conditions", 0, "state"], entityId: ENTITY })).toBe(null);
    expect(
      eventTypesAt({ flow, path: ["actions", 0, "if", 1, "state"], entityId: "event.other" }),
    ).toBe(null);
  });

  it("take every kind of a trigger with several", () => {
    const both = display({
      triggers: [trigger("Both", ["press", "hold"])],
      actions: [check("Both", "on")],
    });

    expect(
      eventTypesAt({ flow: both, path: ["actions", 0, "if", 1, "state"], entityId: ENTITY }),
    ).toEqual(["press", "hold"]);
  });
});

describe("the values of one value name (0.17.0, Fund 29)", () => {
  const entity = {
    entityId: ENTITY,
    domain: "event",
    eventType: "press",
    eventValues: { button: "on" },
  } as unknown as EntityOption;
  const history: EventValueHistory = {
    entityId: ENTITY,
    days: 10,
    isTrimmed: false,
    types: [
      {
        eventType: "press",
        keys: ["button"],
        values: [{ button: "up" }, { button: "on" }],
        count: 2,
      },
      { eventType: "hold", keys: ["button"], values: [{ button: "down" }], count: 1 },
    ],
  };

  it("are the history's of the kinds asked for, then the last event's", () => {
    const values = valuesOfKey({
      entity,
      history,
      learned: [],
      key: "button",
      eventTypes: ["press"],
    });

    expect(values).toEqual([
      { value: "up", isLearned: false },
      { value: "on", isLearned: false },
    ]);
  });

  it("are of every kind when the kind is not known", () => {
    const values = valuesOfKey({ entity, history, learned: [], key: "button", eventTypes: null });

    expect(values.map((item) => item.value)).toEqual(["up", "on", "down"]);
  });

  it("add what came live, marked, each value once", () => {
    const learned = [
      { eventType: "press", values: { button: "off" } },
      { eventType: "press", values: { button: "up" } },
      { eventType: "hold", values: { button: "left" } },
    ];
    const values = valuesOfKey({ entity, history, learned, key: "button", eventTypes: ["press"] });

    expect(values).toEqual([
      { value: "up", isLearned: false },
      { value: "on", isLearned: false },
      { value: "off", isLearned: true },
    ]);
  });

  it("are only what came live and the last event's while there is no history", () => {
    const learned = [{ eventType: "hold", values: { button: "down" } }];

    expect(
      valuesOfKey({ entity, history: null, learned, key: "button", eventTypes: null }),
    ).toEqual([
      { value: "on", isLearned: false },
      { value: "down", isLearned: true },
    ]);
  });
});
