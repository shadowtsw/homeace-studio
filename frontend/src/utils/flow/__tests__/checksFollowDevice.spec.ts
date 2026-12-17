import { describe, expect, it } from "vitest";

import type { FlowChange } from "@/types/editor";

import { applyEditorChange, type EventDevices } from "../triggerIdFollow";

type Config = Record<string, unknown>;

const HALL = "event.hall_dimmer_action";
const BATH = "event.bath_dimmer_action";
const DIAL = "event.hall_dial_action";
const HALL_ID = "Hall dimmer · press";
const BATH_ID = "Bath dimmer · press";

const NAMES: Record<string, string> = {
  [HALL]: "Hall dimmer",
  [BATH]: "Bath dimmer",
  [DIAL]: "Hall dial",
};
const KEYS: Record<string, string[]> = {
  [HALL]: ["button"],
  [BATH]: ["button"],
  [DIAL]: ["direction", "speed"],
};
const devices: EventDevices = {
  nameOf: (entityId) => NAMES[entityId] ?? null,
  keysOf: (entityId) => KEYS[entityId] ?? [],
};

const trigger = (id?: string, entityId: unknown = HALL) => ({
  trigger: "event.received",
  target: { entity_id: entityId },
  options: { event_type: ["press"] },
  ...(id === undefined ? {} : { id }),
});

const asks = (id: unknown) => ({ condition: "trigger", id });
const value = (button: string, entityId: unknown = HALL) => ({
  condition: "state",
  entity_id: entityId,
  attribute: "button",
  state: button,
});

/** HA's if block; HA itself names its branch "then", this is real HA config. */
const ifThen = (conditions: unknown[], then: unknown[] = []) => ({
  if: conditions,
  // oxlint-disable-next-line unicorn/no-thenable
  then,
});

/** A Wenn / Dann as "Taste prüfen" makes it. */
const check = (id: string, button: string) => ifThen([asks(id), value(button)]);

const automation = (extra: Config = {}): Config => ({
  triggers: [trigger(HALL_ID)],
  actions: [check(HALL_ID, "up"), check(HALL_ID, "down")],
  ...extra,
});

const toDevice = (entityId: unknown): FlowChange => ({
  type: "set",
  path: ["triggers", 0, "target", "entity_id"],
  value: entityId,
});

const ifOf = (config: Config, index = 0): unknown =>
  (config.actions as { if: unknown }[])[index]?.if;

describe("applyEditorChange: the checks follow a new device at their trigger (Fund 33, review K3)", () => {
  it("moves every value check to the new device and keeps its value (a copy for the second switch)", () => {
    const after = applyEditorChange({ config: automation(), change: toDevice(BATH), devices });

    expect(ifOf(after, 0)).toEqual([asks(BATH_ID), value("up", BATH)]);
    expect(ifOf(after, 1)).toEqual([asks(BATH_ID), value("down", BATH)]);
    expect(JSON.stringify(after)).not.toContain(HALL);
  });

  it("leaves the value empty („Wert fehlt“) when the new device does not send that value name", () => {
    for (const entityId of [DIAL, "event.unknown"]) {
      const after = applyEditorChange({
        config: automation(),
        change: toDevice(entityId),
        devices,
      });

      expect(ifOf(after, 0)).toEqual([expect.anything(), value("", entityId)]);
      expect(ifOf(after, 1)).toEqual([expect.anything(), value("", entityId)]);
    }
  });

  it("keeps a list of one entity a list", () => {
    const config = automation({ actions: [ifThen([asks(HALL_ID), value("up", [HALL])])] });

    const after = applyEditorChange({ config, change: toDevice(BATH), devices });

    expect(ifOf(after)).toEqual([asks(BATH_ID), value("up", [BATH])]);
  });

  it("follows an ID the user chose too: the Wenn / Dann asks for this trigger alone", () => {
    const own = "Mein Dimmer kurz";
    const config = automation({ triggers: [trigger(own)], actions: [check(own, "up")] });

    const after = applyEditorChange({ config, change: toDevice(BATH), devices });

    expect(ifOf(after)).toEqual([asks(own), value("up", BATH)]);
  });

  it("follows at any depth of „Dann“", () => {
    const config = automation({
      actions: [
        ifThen([asks(HALL_ID)], [check(HALL_ID, "up")]),
        { choose: [{ conditions: [], sequence: [{ parallel: [check(HALL_ID, "down")] }] }] },
      ],
    });

    const after = applyEditorChange({ config, change: toDevice(BATH), devices });

    expect(JSON.stringify(after)).not.toContain(HALL);
  });

  it("keeps every other condition: other entities, without attribute, in „oder“, other IDs, choose", () => {
    const other = ifThen([
      asks(HALL_ID),
      value("up", "event.other"),
      { condition: "time", after: "08:00" },
    ]);
    const noAttribute = ifThen([
      asks(HALL_ID),
      { condition: "state", entity_id: HALL, state: "on" },
      { condition: "state", entity_id: HALL, attribute: "", state: "up" },
      value("up", [HALL, "event.other"]),
    ]);
    const nested = ifThen([asks(HALL_ID), { condition: "or", conditions: [value("up")] }]);
    const twoIds = ifThen([asks([HALL_ID, "Other · press"]), value("up")]);
    const choose = { choose: [{ conditions: [asks(HALL_ID), value("up")], sequence: [] }] };
    const actions = [other, noAttribute, nested, twoIds, choose];

    const after = applyEditorChange({
      config: automation({ actions }),
      change: toDevice(BATH),
      devices,
    });

    // Only the IDs follow; every condition on the hall dimmer stays on it
    expect(JSON.stringify(after).split(HALL).length).toBe(
      JSON.stringify(actions).split(HALL).length,
    );
    expect((after.actions as unknown[])[0]).toEqual(
      ifThen([asks(BATH_ID), value("up", "event.other"), { condition: "time", after: "08:00" }]),
    );
  });

  it("moves nothing when another trigger shares the ID, or the trigger has none", () => {
    const shared = automation({ triggers: [trigger(HALL_ID), trigger(HALL_ID)] });
    const noId = automation({ triggers: [trigger()], actions: [ifThen([value("up")])] });

    const sharedAfter = applyEditorChange({ config: shared, change: toDevice(BATH), devices });
    const noIdAfter = applyEditorChange({ config: noId, change: toDevice(BATH), devices });

    expect(sharedAfter.actions).toEqual(shared.actions);
    expect(noIdAfter.actions).toEqual(noId.actions);
  });

  it("moves nothing without the devices, for another kind only, or several entities", () => {
    const config = automation();
    const kind: FlowChange = {
      type: "set",
      path: ["triggers", 0, "options", "event_type"],
      value: ["hold"],
    };

    const without = applyEditorChange({ config, change: toDevice(BATH) });
    const kindOnly = applyEditorChange({ config, change: kind, devices });
    const several = applyEditorChange({ config, change: toDevice([BATH, HALL]), devices });

    for (const after of [without, kindOnly, several]) {
      expect(JSON.stringify(after.actions).split(HALL).length - 1).toBe(2);
    }
  });

  it("follows also where a formula keeps the ID: the value checks have nothing to do with it", () => {
    const config = automation({ variables: { pressed: "{{ trigger.id }}" } });

    const after = applyEditorChange({ config, change: toDevice(BATH), devices });

    expect(ifOf(after)).toEqual([asks(HALL_ID), value("up", BATH)]);
  });

  it("goes back to the very same automation for the same kind of device, not after an empty value", () => {
    const config = automation();
    const there = applyEditorChange({ config, change: toDevice(BATH), devices });
    const dial = applyEditorChange({ config, change: toDevice(DIAL), devices });

    expect(applyEditorChange({ config: there, change: toDevice(HALL), devices })).toEqual(config);
    // An emptied value stays empty: "Verwerfen" brings HA's back
    expect(ifOf(applyEditorChange({ config: dial, change: toDevice(HALL), devices }))).toEqual([
      asks(HALL_ID),
      value("", HALL),
    ]);
  });
});
