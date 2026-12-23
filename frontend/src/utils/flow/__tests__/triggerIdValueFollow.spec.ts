import { describe, expect, it } from "vitest";

import type { ConfigPath, FlowChange } from "@/types/editor";

import { applyEditorChange } from "../triggerIdFollow";
import { staleValuePart, valueRenameOf } from "../triggerIdValueFollow";

type Config = Record<string, unknown>;

const ON = "Flur Bewegung · on";
const OFF = "Flur Bewegung · off";
const TO: ConfigPath = ["triggers", 0, "to"];

const motion = (id: string | undefined, to: unknown = "on", extra: Config = {}): Config => ({
  trigger: "state",
  entity_id: "binary_sensor.flur_bewegung",
  to,
  ...(id === undefined ? {} : { id }),
  ...extra,
});

const asks = (id: unknown, extra: Config = {}): Config => ({ condition: "trigger", id, ...extra });

const automation = (extra: Config = {}): Config => ({
  alias: "Flurlicht",
  triggers: [motion(ON)],
  conditions: [asks(ON)],
  actions: [
    {
      choose: [{ conditions: [asks([ON, "other"])], sequence: [] }],
      default: [{ condition: "and", conditions: [asks(ON, { enabled: false })] }],
    },
  ],
  mode: "single",
  ...extra,
});

const set = (path: ConfigPath, value: unknown): FlowChange => ({ type: "set", path, value });

const apply = (config: Config, change: FlowChange): Config => applyEditorChange({ config, change });

/** Every ID the flow's "Ausgelöst durch" ask for, in order. */
function askedIn(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(askedIn);
  if (typeof value !== "object" || value === null) return [];
  const record = value as Config;
  const own = record.condition === "trigger" ? [record.id] : [];

  return [...own, ...Object.values(record).flatMap(askedIn)];
}

const idsOf = (config: Config): unknown[] =>
  (config.triggers as Config[]).map((trigger) => trigger.id);

describe("valueRenameOf: the ID follows the value", () => {
  it("renames HomeAce's ID with the value and every condition that asks for it", () => {
    const after = apply(automation(), set(TO, "off"));

    expect(idsOf(after)).toEqual([OFF]);
    expect(askedIn([after.conditions, after.actions])).toEqual([OFF, [OFF, "other"], OFF]);
  });

  it("gives the same config back when the value goes back", () => {
    const before = automation();
    const back = apply(apply(before, set(TO, "off")), set(TO, "on"));

    expect(back).toEqual(before);
  });

  it("keeps the name part when the trigger has another entity by now (owner: only the value)", () => {
    const moved = apply(automation(), set(["triggers", 0, "entity_id"], "binary_sensor.bad"));
    expect(idsOf(moved)).toEqual([ON]);

    expect(idsOf(apply(moved, set(TO, "off")))).toEqual([OFF]);
  });

  it("drops the counter when the new ID is free and gets it back on the way back", () => {
    const before = automation({
      triggers: [motion(ON), motion(`${ON} 2`, "on", { entity_id: "binary_sensor.b" })],
      conditions: [asks(`${ON} 2`)],
    });
    const path: ConfigPath = ["triggers", 1, "to"];
    const after = apply(before, set(path, "off"));

    expect(idsOf(after)).toEqual([ON, OFF]);
    expect(after.conditions).toEqual([asks(OFF)]);
    expect(apply(after, set(path, "on"))).toEqual(before);
  });

  it("counts on when a check already asks for the new ID", () => {
    const before = automation({ conditions: [asks(ON), asks(OFF)] });
    const after = apply(before, set(TO, "off"));

    expect(idsOf(after)).toEqual([`${OFF} 2`]);
    expect(after.conditions).toEqual([asks(`${OFF} 2`), asks(OFF)]);
  });

  it("follows a numeric limit and a time", () => {
    const numeric = automation({
      triggers: [
        { trigger: "numeric_state", entity_id: "sensor.t", above: 20, id: "Bad · above 20" },
      ],
      conditions: [asks("Bad · above 20")],
    });
    const after = apply(numeric, set(["triggers", 0, "above"], 25));
    expect(idsOf(after)).toEqual(["Bad · above 25"]);
    expect(after.conditions).toEqual([asks("Bad · above 25")]);

    const time = automation({
      triggers: [{ trigger: "time", at: "07:00:00", id: "time · 07:00:00" }],
      conditions: [asks("time · 07:00:00")],
    });
    expect(idsOf(apply(time, set(["triggers", 0, "at"], "07:30:00")))).toEqual(["time · 07:30:00"]);
  });

  it("reads the old syntax and a list of triggers in the list", () => {
    const old = automation({
      triggers: [{ platform: "state", entity_id: "binary_sensor.flur_bewegung", to: "on", id: ON }],
    });
    expect(idsOf(apply(old, set(TO, "off")))).toEqual([OFF]);

    const nested = automation({ triggers: [{ triggers: [motion("x"), motion(ON)] }] });
    const after = apply(nested, set(["triggers", 0, "triggers", 1, "to"], "off"));
    expect((after.triggers as { triggers: Config[] }[])[0]!.triggers.map((t) => t.id)).toEqual([
      "x",
      OFF,
    ]);
    expect(after.conditions).toEqual([asks(OFF)]);
  });

  it.each([
    ["the user's own ID", automation({ triggers: [motion("Bewegung im Flur")] })],
    ["an ID another trigger shares", automation({ triggers: [motion(ON), motion(ON, "on")] })],
    [
      "a flow whose formula reads the ID",
      automation({ actions: [{ action: "notify.x", data: { message: "{{ trigger.id }}" } }] }),
    ],
    ["a trigger without an ID", automation({ triggers: [motion(undefined)] })],
  ])("leaves %s as it is", (_, before) => {
    expect(apply(before, set(TO, "off"))).toEqual({
      ...before,
      triggers: (before.triggers as Config[]).map((t, index) =>
        index === 0 ? { ...t, to: "off" } : t,
      ),
    });
  });

  it.each([
    ["a formula", "{{ states('input_text.wert') }}"],
    ["several values", ["off", "unavailable"]],
    ["a blueprint's input", { "!input": "target_state" }],
  ])("leaves the ID when the new value is %s", (_, value) => {
    expect(idsOf(apply(automation(), set(TO, value)))).toEqual([ON]);
  });

  it("leaves the ID when the old value was a blueprint's input", () => {
    const before = automation({
      triggers: [motion("Flur Bewegung · on", { "!input": "target_state" })],
    });
    expect(idsOf(apply(before, set(TO, "off")))).toEqual([ON]);
  });

  it("follows a change of the whole trigger: other entity and value in one step", () => {
    const path: ConfigPath = ["triggers", 0];
    const after = apply(
      automation(),
      set(path, motion(ON, "off", { entity_id: "binary_sensor.bad_bewegung" })),
    );

    expect(idsOf(after)).toEqual([OFF]);
    expect(after.conditions).toEqual([asks(OFF)]);
  });

  it("leaves the ID when the value is taken away (any change)", () => {
    const before = automation();
    const after = apply(before, set(TO, undefined));
    const { to: _, ...without } = motion(ON);

    expect((after.triggers as Config[])[0]).toEqual(without);
    expect(after.conditions).toEqual(before.conditions);
  });

  it("leaves it when the user changes the ID in the same step", () => {
    const path: ConfigPath = ["triggers", 0];
    const after = apply(automation(), set(path, motion("Mein Flur", "off")));
    expect(valueRenameOf({ before: automation(), after, path })).toBeNull();
  });

  it("leaves an event trigger to the kind follow, changes outside the triggers to nobody", () => {
    const event = automation({
      triggers: [
        {
          trigger: "event.received",
          target: { entity_id: "event.dimmer" },
          options: { event_type: ["press"] },
          id: "Dimmer · press",
        },
      ],
    });
    const kindPath: ConfigPath = ["triggers", 0, "options", "event_type"];
    const changed = apply(event, set(kindPath, ["hold"]));
    expect(valueRenameOf({ before: event, after: changed, path: kindPath })).toBeNull();
    // `renameOf` still does it
    expect(idsOf(changed)).toEqual(["Dimmer · hold"]);

    const path: ConfigPath = ["conditions", 0, "id"];
    expect(valueRenameOf({ before: automation(), after: automation(), path })).toBeNull();
  });
});

describe("staleValuePart: what a kept ID still names", () => {
  const STATES = ["on", "off", "unavailable"];

  it.each([
    ["a state", motion(ON, "off"), ON, "on"],
    ["a state with a counter", motion(ON, "off"), `${ON} 2`, "on"],
    ["a limit", { trigger: "numeric_state", above: 25 }, "Bad · above 20", "above 20"],
    ["a time with a counter", { trigger: "time", at: "08:00:00" }, "time · 07:00:00 2", "07:00:00"],
    ["the old syntax", { platform: "sun", event: "sunset" }, "sun · sunrise", "sunrise"],
  ])("names %s", (_, raw, id, old) => {
    expect(staleValuePart({ raw, id, states: STATES })).toBe(old);
  });

  it.each([
    ["the ID fits", motion(OFF, "off"), OFF],
    ["the user's own end", motion("Küche · Licht", "off"), "Küche · Licht"],
    ["no value now", motion(ON, undefined), ON],
    ["a formula as value", motion(ON, "{{ x }}"), ON],
    ["a kind without known values", { trigger: "event", event_type: "b" }, "event · a"],
  ])("says nothing when %s", (_, raw, id) => {
    expect(staleValuePart({ raw, id, states: STATES })).toBeNull();
  });

  it("leaves an event trigger to staleTriggerIdPart", () => {
    const raw = { trigger: "event.received", options: { event_type: ["hold"] } };
    expect(staleValuePart({ raw, id: "Dimmer · press", states: [] })).toBeNull();
  });
});
