import { describe, expect, it } from "vitest";

import type { BlockChip, DisplayBlock, DisplayFlow, EditorCatalog, Flow } from "@/types/editor";

import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";
import { triggerIdPicks } from "../triggerIdChoices";

const texts: FlowTexts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value) => `${value} %`,
  offset: {
    none: "Kein Versatz",
    before: (duration) => `${duration} vorher`,
    after: (duration) => `${duration} nachher`,
  },
  behaviors: {},
  titles: {},
  labels: { to: "zu", at: "um", above: "über", below: "unter", offset: "Versatz" },
  choices: {},
  variants: {
    number: "Feste Zahl",
    entity: "Wert einer Entität",
    timeEntity: "Helfer oder Sensor",
  },
  anyState: "beliebiger Zustand",
  entity: "Entität",
};

/** Two temperature sensors of one thermostat with one name; the others have a name of their own. */
const NAMES = {
  "sensor.mitte_temperatur": "Thermostat Mitte Temperatur",
  "sensor.mitte_temperatur_2": "Thermostat Mitte Temperatur",
  "sensor.mitte_batterie": "Thermostat Mitte Batterie",
  "light.flur": "Flur",
  "input_datetime.wecker": "Wecker",
  "input_datetime.wecker_2": "Wecker",
};
const DOUBLE = new Set([
  "sensor.mitte_temperatur",
  "sensor.mitte_temperatur_2",
  "input_datetime.wecker",
  "input_datetime.wecker_2",
]);

const catalog = {
  triggers: {},
  conditions: {},
  actions: {
    "light.turn_on": {
      name: "Einschalten",
      target: { entity: [{ domain: ["light"] }] },
      fields: {},
    },
    "homeassistant.update_entity": {
      name: "Aktualisieren",
      target: null,
      fields: {
        source: { name: "Quelle", description: null, required: false, selector: { entity: {} } },
        note: { name: "Notiz", description: null, required: false, selector: { text: {} } },
      },
    },
  },
} as unknown as EditorCatalog;

/** `doubleNameIds: null`: as every caller before 0.17.3, without the option. */
function display(
  config: Record<string, unknown>,
  doubleNameIds: ReadonlySet<string> | null = DOUBLE,
  kind: Flow["kind"] = "automation",
): DisplayFlow {
  const flow: Flow = {
    entityId: "automation.test",
    kind,
    config,
    entityNames: NAMES,
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog, texts, ...(doubleNameIds && { doubleNameIds }) });
}

/** Every chip of the flow, at any depth. */
function chipsOf(flow: DisplayFlow): BlockChip[] {
  const ofBlock = (block: DisplayBlock): BlockChip[] => [
    ...block.chips,
    ...block.branches.flatMap((branch) => branch.blocks.flatMap(ofBlock)),
  ];

  return [...flow.triggers, ...flow.conditions, ...flow.actions].flatMap(ofBlock);
}

const marks = (flow: DisplayFlow) =>
  chipsOf(flow)
    .filter((chip) => chip.sameNameId !== undefined || chip.itemIds !== undefined)
    .map(({ text, sameNameId, itemIds }) => ({ text, sameNameId, itemIds }));

const STATE_TRIGGER = { trigger: "state", entity_id: "sensor.mitte_temperatur", to: "21" };

describe("same name twice: chips carry the entity ID (0.17.3)", () => {
  it("gives the chip of an entity its ID when another one has the same name", () => {
    const flow = display({ triggers: [STATE_TRIGGER] });

    expect(marks(flow)).toEqual([
      {
        text: "Thermostat Mitte Temperatur",
        sameNameId: "sensor.mitte_temperatur",
        itemIds: undefined,
      },
    ]);
  });

  it("leaves an entity with a name of its own alone", () => {
    const flow = display({
      triggers: [{ trigger: "state", entity_id: "sensor.mitte_batterie", to: "10" }],
    });

    expect(marks(flow)).toEqual([]);
  });

  it("puts the IDs of a list beside its names, null where the name stands alone", () => {
    const entityIds = ["light.flur", "sensor.mitte_temperatur_2", "sensor.mitte_temperatur"];
    const flow = display({
      actions: [{ action: "light.turn_on", target: { entity_id: entityIds } }],
    });
    const [chip] = chipsOf(flow);

    expect(chip?.items).toEqual([
      "Flur",
      "Thermostat Mitte Temperatur",
      "Thermostat Mitte Temperatur",
    ]);
    expect(chip?.itemIds).toEqual([null, "sensor.mitte_temperatur_2", "sensor.mitte_temperatur"]);
    expect(chip?.sameNameId).toBeUndefined();
  });

  it("gives a list no IDs when none of its names is double", () => {
    const flow = display({
      actions: [
        {
          action: "light.turn_on",
          target: { entity_id: ["light.flur", "sensor.mitte_batterie"] },
        },
      ],
    });

    expect(marks(flow)).toEqual([]);
  });

  it("marks the value of an entity in a limit and the helper of a time", () => {
    const flow = display({
      triggers: [
        { trigger: "numeric_state", entity_id: "light.flur", above: "sensor.mitte_temperatur_2" },
        { trigger: "time", at: "input_datetime.wecker" },
        { trigger: "time", at: { entity_id: "input_datetime.wecker_2", offset: "-00:05:00" } },
      ],
    });

    expect(marks(flow).map((mark) => mark.sameNameId)).toEqual([
      "sensor.mitte_temperatur_2",
      "input_datetime.wecker",
      "input_datetime.wecker_2",
    ]);
  });

  it("marks a field of an action that takes an entity, not a text that looks like an ID", () => {
    const flow = display({
      actions: [
        {
          action: "homeassistant.update_entity",
          data: { source: "sensor.mitte_temperatur", note: "sensor.mitte_temperatur" },
        },
      ],
    });

    expect(marks(flow)).toEqual([
      {
        text: "Thermostat Mitte Temperatur",
        sameNameId: "sensor.mitte_temperatur",
        itemIds: undefined,
      },
    ]);
  });

  it("finds chips inside branches and in a script", () => {
    const step = { action: "light.turn_on", target: { entity_id: "sensor.mitte_temperatur" } };
    const check = { condition: "state", entity_id: "sensor.mitte_temperatur_2", state: "21" };
    const nested = display({
      // HA's if block; HA itself names its branch "then", this is real HA config
      // oxlint-disable-next-line unicorn/no-thenable
      actions: [{ if: [check], then: [step] }],
    });
    const script = display({ sequence: [step] }, DOUBLE, "script");

    expect(marks(nested).map((mark) => mark.sameNameId)).toEqual([
      "sensor.mitte_temperatur_2",
      "sensor.mitte_temperatur",
    ]);
    expect(marks(script).map((mark) => mark.sameNameId)).toEqual(["sensor.mitte_temperatur"]);
  });

  it("never writes the ID into a chip's text, so the ID a trigger gets stays the same", () => {
    const config = { triggers: [STATE_TRIGGER, { ...STATE_TRIGGER, to: "22" }] };
    const withIds = display(config);
    const without = display(config, null);
    const idsOf = (flow: DisplayFlow) => triggerIdPicks({ flow }).map((pick) => pick.value);

    expect(chipsOf(withIds).map((chip) => chip.text)).toEqual(
      chipsOf(without).map((chip) => chip.text),
    );
    expect(idsOf(withIds)).toEqual(idsOf(without));
  });

  it("changes nothing without double names: no field, the same flow bit for bit", () => {
    const config = {
      triggers: [STATE_TRIGGER, { trigger: "time", at: "input_datetime.wecker" }],
      conditions: [{ condition: "numeric_state", entity_id: "light.flur", above: 5 }],
      actions: [
        { action: "light.turn_on", target: { entity_id: ["light.flur", "sensor.mitte_batterie"] } },
      ],
    };
    const plain = display(config, null);

    for (const none of [new Set<string>(), new Set(["sensor.elsewhere"])]) {
      const flow = display(config, none);

      expect(marks(flow)).toEqual([]);
      expect(JSON.stringify(flow)).toBe(JSON.stringify(plain));
    }
    // With double names only the two fields come on top
    const strip = (flow: DisplayFlow) =>
      JSON.stringify(flow, (key, value: unknown) =>
        key === "sameNameId" || key === "itemIds" ? undefined : value,
      );
    expect(strip(display(config))).toBe(JSON.stringify(plain));
  });
});
