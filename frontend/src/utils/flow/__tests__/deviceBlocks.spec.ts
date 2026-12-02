import { describe, expect, it } from "vitest";

import type { BlockSection, DisplayBlock, Flow } from "@/types/editor";

import { blockTypes } from "../blockTypes";
import { deviceDomainsIn, toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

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
  titles: { delay: "Warten", event: "Ereignis auslösen", wait: "Warten auf", if: "Wenn" },
  labels: { device: "Gerät", until: "bis", thenBranch: "Dann" },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
  unknownEntity: "unbekannte Entität",
};

const BED_LIGHT = "8f4e2c4d7a1b4e0f9c3d2b1a0e9f8d7c";

/** HA's words as `GET /api/editor/device-words` hands them out. */
const deviceWords = {
  light: {
    "action_type.turn_on": "{entity_name} einschalten",
    "condition_type.is_on": "Wenn {entity_name} eingeschaltet ist",
    "trigger_type.turned_on": "Sobald {entity_name} eingeschaltet wird",
    "extra_fields.brightness_pct": "Helligkeit",
    "extra_fields.for": "Dauer",
  },
  mobile_app: {
    "action_type.notify": "Eine Benachrichtigung senden",
    "extra_fields.message": "Nachricht",
    "extra_fields.title": "Titel",
  },
  hue: {
    "trigger_type.remote_button_short_press": "„{subtype}“ gedrückt",
    "trigger_subtype.button_1": "Erste Taste",
  },
};

function flowOf(config: Record<string, unknown>, kind: Flow["kind"] = "automation"): Flow {
  return {
    entityId: `${kind}.x`,
    kind,
    config,
    entityNames: { "light.bed_light": "Bed Light", "light.kitchen": "Küche" },
    isEditable: true,
    deviceNames: { dev_bed: "Nachttisch", dev_phone: "Maras Handy", dev_gone: null },
    deviceEntities: {
      [BED_LIGHT]: "light.bed_light",
      "light.bed_light": "light.bed_light",
      "0123456789abcdef0123456789abcdef": null,
      "light.gone": null,
    },
  };
}

function display(config: Record<string, unknown>, kind: Flow["kind"] = "automation") {
  return toDisplayFlow({ flow: flowOf(config, kind), catalog: null, texts, deviceWords });
}

const actionOf = (action: Record<string, unknown>) => display({ actions: [action] }).actions[0];

const LIGHT_ACTION = {
  device_id: "dev_bed",
  domain: "light",
  entity_id: BED_LIGHT,
  type: "turn_on",
  brightness_pct: 60,
};

/** Nothing in it can be changed: no editor, nothing to add, no defaults. */
function expectReadOnly(block: DisplayBlock | undefined): void {
  expect(block?.readOnly).toBe("device");
  expect(block?.isUnknown).toBe(false);
  expect(block?.chips.every((chip) => chip.edit === undefined)).toBe(true);
  expect(block?.addable).toEqual([]);
  expect(block?.defaults).toEqual([]);
}

describe("device blocks", () => {
  it("shows a device action in HA's words, with the device by name and its fields", () => {
    const block = actionOf(LIGHT_ACTION);

    expectReadOnly(block);
    expect(block?.title).toBe("Bed Light einschalten");
    expect(block?.icon).toBe("mdi-devices");
    expect(block?.chips).toEqual([
      { kind: "entity", label: "Gerät", text: "Nachttisch" },
      { kind: "value", label: "Helligkeit", text: "60" },
    ]);
    expect(block?.raw).toEqual(LIGHT_ACTION);
  });

  it("reads the entity by its ID as older versions of HA write it", () => {
    expect(actionOf({ ...LIGHT_ACTION, entity_id: "light.bed_light" })?.title).toBe(
      "Bed Light einschalten",
    );
    // Not described (an old version of the flow): the name it has, else the ID
    expect(actionOf({ ...LIGHT_ACTION, entity_id: "light.kitchen" })?.title).toBe(
      "Küche einschalten",
    );
  });

  it("shows device triggers and conditions, in the old way of writing too", () => {
    const flow = display({
      triggers: [
        {
          trigger: "device",
          device_id: "dev_bed",
          domain: "light",
          entity_id: BED_LIGHT,
          type: "turned_on",
          for: { hours: 0, minutes: 0, seconds: 5 },
          metadata: { secondary: false },
        },
        {
          platform: "device",
          device_id: "dev_bed",
          domain: "hue",
          type: "remote_button_short_press",
          subtype: "button_1",
        },
      ],
      conditions: [
        {
          condition: "device",
          device_id: "dev_bed",
          domain: "light",
          entity_id: BED_LIGHT,
          type: "is_on",
        },
      ],
    });
    const [lightTrigger, button] = flow.triggers;

    expectReadOnly(lightTrigger);
    expect(lightTrigger?.title).toBe("Sobald Bed Light eingeschaltet wird");
    expect(lightTrigger?.chips).toEqual([
      { kind: "entity", label: "Gerät", text: "Nachttisch" },
      { kind: "value", label: "Dauer", text: "5 s" },
    ]);
    expect(button?.title).toBe("„Erste Taste“ gedrückt");
    expect(flow.conditions[0]?.title).toBe("Wenn Bed Light eingeschaltet ist");
    expectReadOnly(flow.conditions[0]);
  });

  it("finds device blocks in lists of triggers, short forms, waits and branches", () => {
    const trigger = {
      trigger: "device",
      device_id: "dev_bed",
      domain: "light",
      entity_id: BED_LIGHT,
      type: "turned_on",
    };
    const condition = {
      condition: "device",
      device_id: "dev_bed",
      domain: "light",
      entity_id: BED_LIGHT,
      type: "is_on",
    };
    const flow = display({
      triggers: [{ triggers: [trigger] }],
      conditions: [{ or: [condition] }],
      // oxlint-disable-next-line unicorn/no-thenable
      actions: [{ wait_for_trigger: [trigger] }, { if: [condition], then: [LIGHT_ACTION] }],
    });
    const titles = (blocks: DisplayBlock[] | undefined) => blocks?.map((block) => block.title);

    expect(titles(flow.triggers[0]?.branches[0]?.blocks)).toEqual([
      "Sobald Bed Light eingeschaltet wird",
    ]);
    expect(titles(flow.conditions[0]?.branches[0]?.blocks)).toEqual([
      "Wenn Bed Light eingeschaltet ist",
    ]);
    expect(titles(flow.actions[0]?.branches[0]?.blocks)).toEqual([
      "Sobald Bed Light eingeschaltet wird",
    ]);
    expect(flow.actions[1]?.branches.map((branch) => titles(branch.blocks))).toEqual([
      ["Wenn Bed Light eingeschaltet ist"],
      ["Bed Light einschalten"],
    ]);
  });

  it("tells a device action from other steps exactly as HA does", () => {
    const device = { device_id: "dev_bed", domain: "light", entity_id: BED_LIGHT, type: "turn_on" };

    // These keys come before device_id in HA's order
    expect(actionOf({ ...device, delay: "00:00:05" })?.title).toBe("Warten");
    expect(actionOf({ ...device, event: "ping" })?.title).toBe("Ereignis auslösen");
    expect(actionOf({ ...device, condition: "device", type: "is_on" })?.title).toBe(
      "Wenn Bed Light eingeschaltet ist",
    );
    // device_id comes before these
    expect(actionOf({ ...device, action: "light.turn_off" })?.title).toBe("Bed Light einschalten");
    // oxlint-disable-next-line unicorn/no-thenable
    expect(actionOf({ ...device, if: [], then: [] })?.title).toBe("Bed Light einschalten");
  });

  it("sends a notification to a phone, with title, message and a short look at its data", () => {
    const block = actionOf({
      alias: "Send notification",
      device_id: "dev_phone",
      domain: "mobile_app",
      type: "notify",
      title: "Licht noch an",
      message: "Alles ausschalten?",
      data: {
        actions: [
          { action: "CONFIRM", title: "Aus" },
          { action: "DISMISS", title: "An lassen" },
        ],
        priority: "high",
        ttl: 0,
      },
    });

    expectReadOnly(block);
    expect(block?.title).toBe("Eine Benachrichtigung senden");
    expect(block?.chips).toEqual([
      { kind: "entity", label: "Gerät", text: "Maras Handy" },
      { kind: "value", label: "Titel", text: "Licht noch an" },
      { kind: "value", label: "Nachricht", text: "Alles ausschalten?" },
      { kind: "value", label: "data", text: "actions: … (2), priority: high, ttl: 0" },
    ]);
  });

  it("is never empty without HA's words: the word for device and the type", () => {
    const words = toDisplayFlow({
      flow: flowOf({
        actions: [
          { device_id: "dev_bed", domain: "zha", entity_id: BED_LIGHT, type: "squawk" },
          { device_id: "dev_bed", domain: "zha", type: "issue_command", subtype: "on" },
        ],
      }),
      catalog: null,
      texts,
    });
    const [withEntity, withSubtype] = words.actions;

    expectReadOnly(withEntity);
    expect(withEntity?.title).toBe("Gerät");
    // Without HA's sentence the entity needs a chip of its own
    expect(withEntity?.chips).toEqual([
      { kind: "entity", label: "Gerät", text: "Nachttisch" },
      { kind: "entity", label: "Entität", text: "Bed Light" },
      { kind: "text", text: "squawk" },
    ]);
    // As HA writes it then
    expect(withSubtype?.chips[withSubtype.chips.length - 1]).toEqual({
      kind: "text",
      text: '"on" issue_command',
    });
  });

  it("marks a device or entity HA no longer has in red", () => {
    const goneDevice = actionOf({ ...LIGHT_ACTION, device_id: "dev_gone" });
    const goneEntity = actionOf({ ...LIGHT_ACTION, entity_id: "0123456789abcdef0123456789abcdef" });
    const goneEntityId = actionOf({ ...LIGHT_ACTION, entity_id: "light.gone" });

    expect(goneDevice?.chips[0]).toEqual({
      kind: "entity",
      label: "Gerät",
      text: "dev_gone",
      isGone: true,
    });
    expect(goneEntity?.title).toBe("<unbekannte Entität> einschalten");
    expect(goneEntity?.chips[1]).toEqual({
      kind: "entity",
      label: "Entität",
      text: "unbekannte Entität",
      isGone: true,
    });
    expect(goneEntityId?.title).toBe("light.gone einschalten");
    expect(goneEntityId?.chips[1]).toEqual({
      kind: "entity",
      label: "Entität",
      text: "light.gone",
      isGone: true,
    });
  });

  it("names a missing entity like HA, and never reads a name as a placeholder", () => {
    expect(actionOf({ device_id: "dev_bed", domain: "light", type: "turn_on" })?.title).toBe(
      "<unbekannte Entität> einschalten",
    );

    const flow = flowOf({ actions: [LIGHT_ACTION] });
    flow.entityNames["light.bed_light"] = "<b>{subtype}</b>";
    const block = toDisplayFlow({ flow, catalog: null, texts, deviceWords }).actions[0];

    expect(block?.title).toBe("<b>{subtype}</b> einschalten");
  });

  it("keeps a step with a device but without the rest HA needs as it is", () => {
    // Without a domain HA takes no device block; the step stays as it is
    expect(actionOf({ device_id: "dev_bed" })?.isUnknown).toBe(true);
  });

  it("is not offered for adding: devices are changed in HA", () => {
    const sections: BlockSection[] = ["trigger", "condition", "action"];

    for (const section of sections) {
      const keys = blockTypes({ section, catalog: null, titles: texts.titles }).map(
        ({ key }) => key,
      );
      expect(keys).not.toContain("device");
    }
  });

  it("lists the integrations of the device blocks, for loading HA's words", () => {
    const config = {
      triggers: [{ trigger: "device", device_id: "a", domain: "hue", type: "x" }],
      actions: [
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [], then: [LIGHT_ACTION, { ...LIGHT_ACTION, domain: "mobile_app" }] },
        LIGHT_ACTION,
      ],
      sequence: [{ action: "light.turn_on", target: { device_id: "a" } }],
    };

    expect(deviceDomainsIn(config)).toEqual(["hue", "light", "mobile_app"]);
  });
});
