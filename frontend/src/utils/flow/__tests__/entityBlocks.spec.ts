import { describe, expect, it } from "vitest";

import type { EditorCatalog, EntityOption } from "@/types/editor";

import { entityFit, sceneMisfit } from "../entityBlocks";
import { isScriptStartBlock } from "../scriptStart";

function entity(entityId: string, overrides: Partial<EntityOption> = {}): EntityOption {
  return {
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "off",
    unit: null,
    deviceClass: null,
    options: null,
    deviceId: null,
    deviceName: null,
    areaId: null,
    areaName: null,
    labels: [],
    categoryPath: null,
    isInRegistry: true,
    labelIds: [],
    isHidden: false,
    isDisabled: false,
    ...overrides,
  };
}

const catalog: EditorCatalog = {
  triggers: {},
  conditions: {},
  actions: {
    "light.turn_on": { name: "Einschalten", fields: {} },
    "light.turn_off": { name: "Ausschalten", fields: {} },
    "climate.set_temperature": {
      name: "Zieltemperatur einstellen",
      fields: { hvac_mode: { required: true, default: "heat" } },
    },
  },
} as unknown as EditorCatalog;

/** The obvious choices; what is "also often used" comes below them. */
const labels = (fit: ReturnType<typeof entityFit>) =>
  "choices" in fit
    ? fit.choices.filter((choice) => !choice.isCommon).map((choice) => choice.label)
    : fit;
const common = (
  entityId: string,
  overrides: Partial<EntityOption> = {},
  section: "trigger" | "condition" | "action" = "trigger",
) => {
  const fit = entityFit({ entity: entity(entityId, overrides), section, catalog });
  return "choices" in fit ? fit.choices.filter((choice) => choice.isCommon) : [];
};

describe("entity blocks", () => {
  it("offers a motion sensor on 'Wenn' as detected / no motion, with HA's states", () => {
    const motion = entity("binary_sensor.flur", { deviceClass: "motion" });
    const fit = entityFit({ entity: motion, section: "trigger", catalog });

    expect(labels(fit)).toEqual([{ key: "motionOn" }, { key: "motionOff" }]);
    expect("choices" in fit && fit.choices[0]?.item).toEqual({
      trigger: "state",
      entity_id: "binary_sensor.flur",
      to: "on",
    });
  });

  it("tells a door contact from a motion sensor and leaves out passing states", () => {
    const door = entity("binary_sensor.tuer", { deviceClass: "door" });
    const cover = entity("cover.markise");

    expect(labels(entityFit({ entity: door, section: "condition", catalog }))).toEqual([
      { key: "isOpen" },
      { key: "isClosed" },
    ]);
    expect(labels(entityFit({ entity: cover, section: "trigger", catalog }))).toEqual([
      { key: "opens" },
      { key: "closes" },
    ]);
  });

  it("starts a measured value's limit at what it shows now, so the block is valid at once", () => {
    const wind = entity("sensor.wind", { state: "12", unit: "km/h" });
    const fit = entityFit({ entity: wind, section: "trigger", catalog });

    expect("choices" in fit && fit.choices.slice(0, 2).map((choice) => choice.item)).toEqual([
      { trigger: "numeric_state", entity_id: "sensor.wind", above: 12 },
      { trigger: "numeric_state", entity_id: "sensor.wind", below: 12 },
    ]);
  });

  it("offers below them what is also often used: changes, for a while, unreachable (F22)", () => {
    const real = ["unavailable", "unknown"];
    const ids = { entity_id: "binary_sensor.flur" };
    const motion = { deviceClass: "motion", deviceId: "abc" };

    expect(common("binary_sensor.flur", motion)).toEqual([
      {
        isCommon: true,
        label: { key: "stateChanges" },
        sub: { key: "stateChangesSub" },
        item: { trigger: "state", ...ids, not_from: real, not_to: real },
      },
      {
        isCommon: true,
        label: { key: "motionOffFor", params: { minutes: "5" } },
        item: { trigger: "state", ...ids, to: "off", for: { hours: 0, minutes: 5, seconds: 0 } },
      },
      {
        isCommon: true,
        label: { key: "unavailableFor", params: { minutes: "5" } },
        item: {
          trigger: "state",
          ...ids,
          to: "unavailable",
          for: { hours: 0, minutes: 5, seconds: 0 },
        },
      },
    ]);
  });

  it.each([
    ["binary_sensor.tuer", { deviceClass: "door" }, "openFor", { to: "on" }],
    ["cover.markise", {}, "openFor", { to: "open" }],
    ["light.flur", {}, "onFor", { to: "on" }],
    ["script.abend", {}, "onFor", { to: "on" }],
    ["person.x", { state: "home" }, "awayFor", { to: "not_home" }],
    ["sensor.wind", { state: "12" }, "aboveFor", { trigger: "numeric_state", above: 12 }],
  ])("knows the 'for a while' of %s", (entityId, overrides, key, item) => {
    expect(common(entityId, overrides)[1]).toMatchObject({ label: { key }, item });
  });

  it("offers 'unreachable' only for something that has a device", () => {
    const keys = (entityId: string, overrides: Partial<EntityOption> = {}) =>
      common(entityId, overrides).map(({ label }) => ("key" in label ? label.key : ""));

    expect(keys("input_boolean.gaeste")).toEqual(["stateChanges", "onFor"]);
    expect(keys("light.flur", { deviceId: "abc" })).toEqual([
      "stateChanges",
      "onFor",
      "unavailableFor",
    ]);
    // An automation is switched on all the time, and a select has no state to wait in
    expect(keys("automation.x")).toEqual(["stateChanges"]);
    expect(keys("input_select.modus", { options: ["Tag", "Nacht"] })).toEqual(["stateChanges"]);
  });

  it("offers a password helper as a condition whose state is typed in, and says so", () => {
    const pin = entity("input_text.pin", { state: "", isStateHidden: true });

    expect(entityFit({ entity: pin, section: "condition", catalog })).toEqual({
      choices: [
        {
          label: { key: "isTypedState" },
          sub: { key: "isTypedStateSub" },
          // Asks first: the second line says why no state is offered
          isAsked: true,
          // No state at all: the field asks for one. An empty one would compare with an empty text
          item: { condition: "state", entity_id: "input_text.pin" },
        },
      ],
    });
    expect(labels(entityFit({ entity: pin, section: "trigger", catalog }))).toEqual([
      { key: "changes" },
    ]);
  });

  it("offers an open text helper with what it holds right now", () => {
    const note = entity("input_text.note", { state: "Hallo" });

    expect(labels(entityFit({ entity: note, section: "condition", catalog }))).toEqual([
      { key: "isState", state: "Hallo" },
    ]);
  });

  it("adds nothing where one choice goes in at once, and nothing to conditions and actions", () => {
    expect(common("scene.abend")).toEqual([]);
    expect(common("button.klingel")).toEqual([]);
    expect(common("weather.home", { state: "sunny" })).toEqual([]);
    expect(common("binary_sensor.flur", { deviceClass: "motion" }, "condition")).toEqual([]);
    expect(common("light.flur", {}, "action")).toEqual([]);
  });

  it("names unknown states as they are", () => {
    const select = entity("input_select.modus", { options: ["Tag", "Nacht"], state: "Tag" });

    expect(labels(entityFit({ entity: select, section: "condition", catalog }))).toEqual([
      { key: "isState", state: "Tag" },
      { key: "isState", state: "Nacht" },
    ]);
  });

  it("offers only the actions HA describes, named by HA, with the target and HA's defaults", () => {
    const fit = entityFit({ entity: entity("light.flur"), section: "action", catalog });

    expect(labels(fit)).toEqual([{ text: "Einschalten" }, { text: "Ausschalten" }]);
    expect("choices" in fit && fit.choices[0]?.item).toEqual({
      action: "light.turn_on",
      target: { entity_id: "light.flur" },
    });

    const heating = entityFit({ entity: entity("climate.bad"), section: "action", catalog });
    expect("choices" in heating && heating.choices[0]?.item).toEqual({
      action: "climate.set_temperature",
      data: { hvac_mode: "heat" },
      target: { entity_id: "climate.bad" },
    });
  });

  it("says why sensors cannot be told to do anything", () => {
    expect(entityFit({ entity: entity("binary_sensor.flur"), section: "action", catalog })).toEqual(
      {
        reason: "sensor",
      },
    );
    expect(
      entityFit({ entity: entity("sensor.wind", { state: "3" }), section: "action", catalog }),
    ).toEqual({
      reason: "measure",
    });
    expect(entityFit({ entity: entity("weather.home"), section: "action", catalog })).toEqual({
      reason: "noAction",
    });
  });

  it("treats helpers like devices: a switch turns on, a number has a limit", () => {
    const guests = entity("input_boolean.gaeste");
    const target = entity("input_number.soll", { state: "21.5" });

    expect(labels(entityFit({ entity: guests, section: "trigger", catalog }))).toEqual([
      { key: "turnsOn" },
      { key: "turnsOff" },
    ]);
    expect("choices" in entityFit({ entity: target, section: "condition", catalog })).toBe(true);
    expect(labels(entityFit({ entity: target, section: "condition", catalog }))).toEqual([
      { key: "isAbove" },
      { key: "isBelow" },
    ]);
  });

  it("lets a scene or a button fire, but has nothing to check", () => {
    const scene = entity("scene.abend", { state: "2026-11-25T20:00:00+00:00" });
    const fit = entityFit({ entity: scene, section: "trigger", catalog });

    expect(labels(fit)).toEqual([{ key: "fires" }]);
    // Never when the device drops out or comes back, or it would "fire" on its own
    expect("choices" in fit && fit.choices[0]?.item).toEqual({
      trigger: "state",
      entity_id: "scene.abend",
      not_from: ["unavailable", "unknown"],
      not_to: ["unavailable", "unknown"],
    });
    expect(entityFit({ entity: scene, section: "condition", catalog })).toEqual({
      reason: "noCondition",
    });
  });

  describe("an event entity on 'Wenn' (0.17.0, Fund 13)", () => {
    const withReceived = {
      ...catalog,
      triggers: { "event.received": { name: "Ereignis empfangen", fields: {} } },
    } as unknown as EditorCatalog;
    const remote = (overrides: Partial<EntityOption> = {}) =>
      entity("event.somrig_action", {
        state: "2026-12-14T09:00:00+00:00",
        deviceId: "somrig",
        attributeValues: { event_type: ["1_short_release", "2_short_release", "1_long_press"] },
        ...overrides,
      });
    const anyEvent = {
      trigger: "state",
      entity_id: "event.somrig_action",
      not_from: ["unavailable", "unknown"],
      not_to: ["unavailable", "unknown"],
    };

    it("offers one choice per kind, in HA's order, each as HA's 'Ereignis empfangen'", () => {
      const fit = entityFit({ entity: remote(), section: "trigger", catalog: withReceived });

      expect(labels(fit)).toEqual(
        ["1_short_release", "2_short_release", "1_long_press"].map((state) => ({
          key: "eventType",
          state,
          attribute: "event_type",
        })),
      );
      expect("choices" in fit && fit.choices[1]?.item).toEqual({
        trigger: "event.received",
        target: { entity_id: "event.somrig_action" },
        options: { event_type: ["2_short_release"] },
      });
    });

    it("keeps any event below them, and a device that drops out", () => {
      const fit = entityFit({ entity: remote(), section: "trigger", catalog: withReceived });
      const found = "choices" in fit ? fit.choices.filter((choice) => choice.isCommon) : [];

      expect(found.map((choice) => choice.label)).toEqual([
        { key: "anyEvent" },
        { key: "unavailableFor", params: { minutes: "5" } },
      ]);
      expect(found[0]?.item).toEqual(anyEvent);
      expect(found[0]?.sub).toMatchObject({ key: "anyEventSub" });
    });

    it("on an older HA without the trigger offers any event and says why, in a menu", () => {
      const fit = entityFit({ entity: remote({ deviceId: null }), section: "trigger", catalog });

      expect("choices" in fit && fit.choices).toEqual([
        {
          label: { key: "anyEvent" },
          sub: { key: "eventsLater", params: { count: "0" } },
          item: anyEvent,
          isAsked: true,
        },
      ]);
    });

    it("without listed kinds offers any event, which goes in at once", () => {
      const plain = remote({ attributeValues: undefined, deviceId: null });
      const fit = entityFit({ entity: plain, section: "trigger", catalog: withReceived });

      expect("choices" in fit && fit.choices).toEqual([
        {
          label: { key: "anyEvent" },
          sub: { key: "anyEventSub", params: { count: "0" } },
          item: anyEvent,
        },
      ]);
    });

    it("offers short kinds only, each once and not endless, and says how many are left", () => {
      const many = Array.from({ length: 45 }, (_, index) => `kind_${index}`);
      const listed = ["x".repeat(101), "kind_0", ...many];
      const fit = entityFit({
        entity: remote({ attributeValues: { event_type: listed } }),
        section: "trigger",
        catalog: withReceived,
      });
      const kinds = "choices" in fit ? fit.choices.filter((choice) => !choice.isCommon) : [];
      const any = "choices" in fit ? fit.choices.find((choice) => choice.isCommon) : undefined;

      expect(kinds).toHaveLength(40);
      expect(kinds[0]?.item).toMatchObject({ options: { event_type: ["kind_0"] } });
      // 46 different kinds listed (45 plus the long one), 40 offered
      expect(any?.sub).toEqual({ key: "moreEventTypes", params: { count: "6" } });
    });

    it("has nothing to check and nothing to do", () => {
      expect(entityFit({ entity: remote(), section: "condition", catalog })).toEqual({
        reason: "noCondition",
      });
      expect(entityFit({ entity: remote(), section: "action", catalog })).toEqual({
        reason: "noAction",
      });
    });
  });

  describe("an event entity that sends values (0.17.0, Fund 18)", () => {
    const withReceived = {
      ...catalog,
      triggers: { "event.received": { name: "Ereignis empfangen", fields: {} } },
    } as unknown as EditorCatalog;
    const dimmer = entity("event.dimmer_action", {
      state: "2026-12-14T09:00:00+00:00",
      eventType: "press_release",
      eventValues: { button: "on" },
      attributeValues: { event_type: ["press", "hold", "press_release"] },
    });
    const history = {
      entityId: "event.dimmer_action",
      days: 10,
      isTrimmed: false,
      types: [
        { eventType: "press", keys: ["button"], values: [{ button: "up" }], count: 1 },
        { eventType: "hold", keys: [], values: [], count: 2 },
      ],
    };
    const kinds = (fit: ReturnType<typeof entityFit>) =>
      "choices" in fit ? fit.choices.filter((choice) => !choice.isCommon) : [];

    it("on the flow's own Wenn asks for the value of a kind with values, and of one never seen", () => {
      const fit = entityFit({
        entity: dimmer,
        section: "trigger",
        catalog: withReceived,
        eventHistory: history,
      });
      const [press, hold, release] = kinds(fit);

      expect(press?.eventStage).toEqual({ eventType: "press" });
      expect(press?.sub).toEqual({ key: "eventAsks", params: { keys: "button" } });
      // Came without values: goes in at once, like a switch that sends only its kind
      expect(hold?.eventStage).toBeUndefined();
      expect(hold?.sub).toEqual({ key: "eventPlain" });
      // The last event was of this kind and brought a button
      expect(release?.eventStage).toEqual({ eventType: "press_release" });
      expect(release?.item).toMatchObject({ options: { event_type: ["press_release"] } });
    });

    it("without the history asks for every kind; one never seen says so", () => {
      const fit = entityFit({ entity: dimmer, section: "trigger", catalog: withReceived });
      const [press] = kinds(fit);

      expect(press?.eventStage).toEqual({ eventType: "press" });
      expect(press?.sub).toEqual({ key: "eventNever" });
    });

    it("in a wait or a blueprint place offers the kind only, and says in grey why no value", () => {
      for (const place of ["wait", "lane"] as const) {
        const fit = entityFit({
          entity: dimmer,
          section: "trigger",
          catalog: withReceived,
          place,
          eventHistory: history,
        });
        const offered = kinds(fit);

        expect(offered.some((choice) => choice.eventStage)).toBe(false);
        expect(offered[0]?.sub).toEqual({ key: "eventEvery", params: { keys: "button" } });
        expect(offered.at(-1)).toEqual({
          label: { key: "eventValueOnly" },
          sub: { key: place === "wait" ? "eventValueOnlyWait" : "eventValueOnlyLane" },
          item: {},
          isDisabled: true,
        });
      }
    });

    it("is no condition: its values are checked by a Wenn / Dann in Dann", () => {
      expect(entityFit({ entity: dimmer, section: "condition", catalog })).toEqual({
        reason: "eventCondition",
      });
    });

    it("leaves a switch that sends only its kind as it was (Fund 13)", () => {
      const somrig = entity("event.somrig_action", {
        eventType: "1_short_release",
        attributeValues: { event_type: ["1_short_release"] },
      });
      const fit = entityFit({ entity: somrig, section: "trigger", catalog: withReceived });

      expect(kinds(fit)[0]).not.toHaveProperty("eventStage");
      expect(kinds(fit)[0]).not.toHaveProperty("sub");
    });
  });

  it("lets an entity without known states change, but not by dropping out", () => {
    const weather = entity("sensor.wetter", { state: "sonnig" });
    const fit = entityFit({ entity: weather, section: "trigger", catalog });

    expect(labels(fit)).toEqual([{ key: "changes" }]);
    expect("choices" in fit && fit.choices[0]?.item).toEqual({
      trigger: "state",
      entity_id: "sensor.wetter",
      not_from: ["unavailable", "unknown"],
      not_to: ["unavailable", "unknown"],
    });
  });

  it("offers automations only the actions HA describes", () => {
    const withAutomation = {
      ...catalog,
      actions: { ...catalog.actions, "automation.trigger": { name: "Ausführen", fields: {} } },
    } as unknown as EditorCatalog;

    expect(
      labels(
        entityFit({
          entity: entity("automation.licht"),
          section: "action",
          catalog: withAutomation,
        }),
      ),
    ).toEqual([{ text: "Ausführen" }]);
  });

  it("takes a disabled entity nowhere, and says so (0.17.0, Fund 8)", () => {
    const off = entity("light.flur", { isDisabled: true });

    for (const section of ["trigger", "condition", "action"] as const) {
      expect(entityFit({ entity: off, section, catalog })).toEqual({ reason: "disabled" });
    }
    expect(sceneMisfit(off)).toBe("disabled");
  });

  it("knows what a scene can hold", () => {
    expect(sceneMisfit(entity("light.flur"))).toBeNull();
    expect(sceneMisfit(entity("binary_sensor.flur"))).toBe("sceneSensor");
    expect(sceneMisfit(entity("sensor.wind"))).toBe("sceneMeasure");
    expect(sceneMisfit(entity("weather.home"))).toBe("sceneOther");
  });
  it("offers a script on 'Dann' as run and wait, or start without waiting", () => {
    const withStart = {
      ...catalog,
      actions: { ...catalog.actions, "script.turn_on": { name: "Einschalten", fields: {} } },
    } as unknown as EditorCatalog;
    const script = entity("script.gute_nacht_neu", { scriptKey: "gute_nacht" });
    const fit = entityFit({ entity: script, section: "action", catalog: withStart });

    expect(labels(fit)).toEqual([{ key: "runScript" }, { key: "startScript" }]);
    // Run: a direct call by the key in scripts.yaml, which waits
    expect("choices" in fit && fit.choices[0]?.item).toEqual({ action: "script.gute_nacht" });
    // Start: HA's script.turn_on with the script as target
    expect("choices" in fit && fit.choices[1]?.item).toMatchObject({
      action: "script.turn_on",
      target: { entity_id: "script.gute_nacht_neu" },
    });
    // Without a known key (a script just created), its object ID is the key
    const fresh = entityFit({ entity: entity("script.neu"), section: "action", catalog });
    expect("choices" in fresh && fresh.choices.map((choice) => choice.item)).toEqual([
      { action: "script.neu" },
    ]);
  });

  it("recognizes a block that starts a script without waiting, also in the old style", () => {
    expect(isScriptStartBlock({ action: "script.turn_on" })).toBe(true);
    expect(isScriptStartBlock({ service: "script.turn_on" })).toBe(true);
    expect(isScriptStartBlock({ action: "script.gute_nacht" })).toBe(false);
    expect(isScriptStartBlock(null)).toBe(false);
  });
});
