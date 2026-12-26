import { describe, expect, it } from "vitest";

import type { DisplayFlow, Flow } from "@/types/editor";

import { applyFlowChange } from "../flowChanges";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";
import { triggerIdChanges, triggerIdOptions, type TriggerIdChoiceTexts } from "../triggerIdChoices";

type Config = Record<string, unknown>;

const texts = {
  titles: { trigger: "Ausgelöst durch", state: "Zustand ändert sich", time: "Uhrzeit" },
  labels: { id: "ID", to: "zu", at: "um" },
  choices: {},
  variants: {},
  entity: "Entität",
  offset: {
    none: "keiner",
    before: (value: string) => `-${value}`,
    after: (value: string) => value,
  },
  durationParts: {},
  triggerIds: {
    quoted: (text: string) => `„${text}“`,
    none: (id: string) => `Kein Auslöser hat die ID „${id}“`,
    follow: (count: number) => `${count} ziehen mit`,
    usedBy: (count: number) => `von ${count} benutzt`,
    formulaKeeps: (ids: string[]) => `Formel behält ${ids.join(", ")}`,
    inDefaults: (places: string[]) => `Vorgabe von ${places.join(", ")}`,
  },
} as unknown as FlowTexts;
const choiceTexts: TriggerIdChoiceTexts = {
  has: (id) => `ID „${id}“`,
  gets: (id) => `bekommt die ID „${id}“`,
  disabled: "deaktiviert",
  place: "Platz",
};

const MOTION = "binary_sensor.flur_bewegung";
const DIMMER = "event.dimmer_action";
const names = { [MOTION]: "Flur Bewegung", [DIMMER]: "Dimmer Aktion" };
const motion = (to: string, extra: Config = {}) => ({
  trigger: "state",
  entity_id: MOTION,
  to,
  ...extra,
});
const asks = (id: unknown) => ({ condition: "trigger", id });
/** HA's if block; HA itself names its branch "then", this is real HA config. */
const ifThen = (conditions: unknown[]) => ({
  if: conditions,
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
});

function display(config: Config): DisplayFlow {
  const flow: Flow = {
    entityId: "automation.flurlicht",
    kind: "automation",
    config,
    entityNames: names,
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog: null, texts });
}

const options = (config: Config, nameOf?: (entityId: string) => string | null) =>
  triggerIdOptions({ flow: display(config), nameOf, texts: choiceTexts }).map(({ value, sub }) => ({
    value,
    sub,
  }));

/** Applies the change of the edit and what follows it, as the flow view sends them. */
function pick({
  config,
  path,
  value,
}: {
  config: Config;
  path: (string | number)[];
  value: unknown;
}) {
  const flow = display(config);
  const { changes, given } = triggerIdChanges({ role: { kind: "condition" }, value, flow });
  const all = [{ type: "set" as const, path, value }, ...changes];
  const result = all.reduce(
    (current, change) => applyFlowChange({ config: current, change }),
    config,
  );
  return { config: result, given };
}

describe("the choice of 'Ausgelöst durch' (0.17.0, G2)", () => {
  it("lists every trigger with the ID it has, or the one it gets", () => {
    expect(
      options({
        triggers: [
          motion("on"),
          motion("off", { id: "flur_aus", for: "00:05:00" }),
          { trigger: "time", at: "07:00:00" },
          { trigger: "sun", event: "sunset" },
          { trigger: "numeric_state", entity_id: "sensor.temp", above: 20, below: 30 },
          { trigger: "homeassistant", event: "start" },
        ],
      }),
    ).toEqual([
      { value: "Flur Bewegung · on", sub: "bekommt die ID „Flur Bewegung · on“" },
      { value: "flur_aus", sub: "ID „flur_aus“" },
      { value: "time · 07:00:00", sub: "bekommt die ID „time · 07:00:00“" },
      { value: "sun · sunset", sub: "bekommt die ID „sun · sunset“" },
      {
        value: "sensor.temp · above 20 below 30",
        sub: "bekommt die ID „sensor.temp · above 20 below 30“",
      },
      { value: "homeassistant · start", sub: "bekommt die ID „homeassistant · start“" },
    ]);
  });

  it("keeps the decimals of a limit, and leaves out one given by an entity (Session 108, finding 8)", () => {
    const numeric = (limits: Config) => ({
      trigger: "numeric_state",
      entity_id: "sensor.temp",
      ...limits,
    });

    expect(
      options({
        triggers: [
          numeric({ above: 20.5 }),
          numeric({ above: "21.5", below: 30 }),
          numeric({ above: "input_number.grenze", below: "25.5" }),
          numeric({ above: "input_number.grenze" }),
          { trigger: "time", at: "input_datetime.wecker" },
          { trigger: "time", at: "07:00:00.5" },
        ],
      }).map((option) => option.value),
    ).toEqual([
      "sensor.temp · above 20.5",
      "sensor.temp · above 21.5 below 30",
      "sensor.temp · below 25.5",
      "sensor.temp",
      "time",
      "time · 07:00:00.5",
    ]);
  });

  it("names what a calendar, a place or a notification waits for (Session 108, finding 8)", () => {
    const calendar = (extra: Config) => ({
      trigger: "calendar",
      entity_id: "calendar.muell",
      ...extra,
    });

    expect(
      options({
        triggers: [
          calendar({ event: "start" }),
          calendar({ event: "end", offset: "-00:15:00" }),
          { trigger: "calendar", options: { entity_id: "calendar.muell", event: "end" } },
          { trigger: "geo_location", source: "usgs", zone: "zone.home", event: "enter" },
          { trigger: "persistent_notification", update_type: ["added"] },
        ],
      }).map((option) => option.value),
    ).toEqual([
      "calendar.muell · start",
      "calendar.muell · end",
      "calendar.muell · end 2",
      expect.stringMatching(/ · enter$/),
      "persistent_notification · added",
    ]);
  });

  it("never offers an ID the flow has already, nor one a condition asks for", () => {
    expect(
      options({
        triggers: [motion("on", { id: "Flur Bewegung · on" }), motion("on"), motion("on")],
        conditions: [asks("Flur Bewegung · on 2")],
      }).map((option) => option.value),
    ).toEqual(["Flur Bewegung · on", "Flur Bewegung · on 3", "Flur Bewegung · on 4"]);
  });

  it("names an event entity's ID by its device, like the checks of Fund 18", () => {
    const event = {
      trigger: "event.received",
      target: { entity_id: DIMMER },
      options: { event_type: ["hold"] },
    };
    const nameOf = (entityId: string) => (entityId === DIMMER ? "Wohnzimmer Dimmer" : null);

    expect(options({ triggers: [event] }, nameOf)[0]?.value).toBe("Wohnzimmer Dimmer · hold");
    expect(options({ triggers: [event] })[0]?.value).toBe("Dimmer Aktion · hold");
  });

  it("leaves out a value that is a formula or one of several", () => {
    expect(
      options({
        triggers: [motion("{{ states('input_text.x') }}"), motion(["on", "off"] as never)],
      }).map((option) => option.value),
    ).toEqual(["Flur Bewegung", "Flur Bewegung 2"]);
  });

  it("keeps a trigger's number where a condition asks for it already", () => {
    expect(options({ triggers: [motion("on"), motion("off")], conditions: [asks("1")] })).toEqual([
      { value: "Flur Bewegung · on", sub: "bekommt die ID „Flur Bewegung · on“" },
      { value: "1", sub: "ID „1“" },
    ]);
  });

  it("picks triggers that share an ID together, and says which one is switched off", () => {
    const lines = triggerIdOptions({
      flow: display({
        triggers: [
          motion("on", { id: "flur", enabled: false }),
          motion("off", { id: "flur", enabled: false }),
          motion("on", { id: "an", enabled: false }),
        ],
      }),
      texts: choiceTexts,
    });

    expect(lines.map(({ value, label, sub }) => ({ value, label, sub }))).toEqual([
      {
        value: "flur",
        label: "Zustand ändert sich Flur Bewegung zu on / Zustand ändert sich Flur Bewegung zu off",
        sub: "ID „flur“ · deaktiviert",
      },
      {
        value: "an",
        label: "Zustand ändert sich Flur Bewegung zu on",
        sub: "ID „an“ · deaktiviert",
      },
    ]);
  });
});

describe("what follows a pick in 'Ausgelöst durch' (0.17.0, G2)", () => {
  const config: Config = {
    triggers: [
      motion("on"),
      motion("off", { id: "flur_aus" }),
      { trigger: "time", at: "07:00:00" },
    ],
    conditions: [asks("flur_aus")],
  };

  it("gives a picked trigger without an ID the one it was offered with, in the same step", () => {
    const { config: after, given } = pick({
      config,
      path: ["conditions", 0, "id"],
      value: ["flur_aus", "Flur Bewegung · on", "time · 07:00:00"],
    });

    expect(after.triggers).toEqual([
      motion("on", { id: "Flur Bewegung · on" }),
      motion("off", { id: "flur_aus" }),
      { trigger: "time", at: "07:00:00", id: "time · 07:00:00" },
    ]);
    expect(after.conditions).toEqual([asks(["flur_aus", "Flur Bewegung · on", "time · 07:00:00"])]);
    expect(given).toEqual([
      ["triggers", 0, "id"],
      ["triggers", 2, "id"],
    ]);
  });

  it("gives nothing for an ID typed by hand, nor for one a trigger has already", () => {
    const { config: after, given } = pick({
      config,
      path: ["conditions", 0, "id"],
      value: ["flur_aus", "abend"],
    });

    expect(after.triggers).toEqual(config.triggers);
    expect(given).toEqual([]);
  });

  it("works on the flow as it is at the click: an ID HA gave meanwhile stays", () => {
    // Opened while trigger 0 had no ID; HA gave it one before the click
    const now = {
      ...config,
      triggers: [motion("on", { id: "von_ha" }), ...(config.triggers as unknown[]).slice(1)],
    };
    const { config: after } = pick({
      config: now,
      path: ["conditions", 0, "id"],
      value: ["Flur Bewegung · on"],
    });

    expect((after.triggers as Config[])[0]?.id).toBe("von_ha");
    // The condition asks for an ID no trigger has: it shows in orange
    expect(display(after).conditions[0]?.chips[0]?.isMissing).toBe(true);
  });
});

describe("a trigger's new ID goes into its conditions (0.17.0, G2)", () => {
  const rename = ({ config, from, to }: { config: Config; from: string; to: unknown }) => {
    const flow = display(config);
    const role = { kind: "trigger" as const, triggerPath: ["triggers", 0], from };
    const { changes } = triggerIdChanges({ role, value: to, flow });
    const all = [{ type: "set" as const, path: ["triggers", 0, "id"], value: to }, ...changes];
    return all.reduce((current, change) => applyFlowChange({ config: current, change }), config);
  };

  it("renames it in every 'Ausgelöst durch', a single ID and a list as they were", () => {
    const after = rename({
      config: {
        triggers: [motion("on", { id: "flur" })],
        conditions: [asks("flur")],
        actions: [ifThen([asks(["flur", "x"])])],
      },
      from: "flur",
      to: "Flur an",
    });

    expect(after.conditions).toEqual([asks("Flur an")]);
    expect((after.actions as Config[])[0]?.if).toEqual([asks(["Flur an", "x"])]);
  });

  it("lets a condition ask for both where another trigger keeps the old ID", () => {
    const after = rename({
      config: {
        triggers: [motion("on", { id: "flur" }), motion("off", { id: "flur" })],
        conditions: [asks("flur")],
      },
      from: "flur",
      to: "Flur an",
    });

    expect(after.conditions).toEqual([asks(["flur", "Flur an"])]);
  });

  it("follows a trigger's number when it gets its first ID", () => {
    const after = rename({
      config: { triggers: [motion("on")], conditions: [asks(["0", 0])] },
      from: "0",
      to: "Flur an",
    });

    expect(after.conditions).toEqual([asks(["Flur an"])]);
  });

  it("changes nothing else when the ID stays or goes", () => {
    const config = { triggers: [motion("on", { id: "flur" })], conditions: [asks("x")] };
    for (const to of ["flur", undefined, ""]) {
      const role = { kind: "trigger" as const, triggerPath: ["triggers", 0], from: "flur" };
      expect(triggerIdChanges({ role, value: to, flow: display(config) }).changes).toEqual([]);
    }
  });
});
