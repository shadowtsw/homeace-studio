import type { HaEvent } from "../ha/ha.types";
import {
  changesGroupClasses,
  isRelevantChange,
  LIVE_EVENTS_MAX,
  liveStateOf,
  mergeLiveStates,
  runEntityOf,
} from "./live-events";

function stateChanged(entityId: string, oldState: string | null, newState: string | null): HaEvent {
  return {
    event_type: "state_changed",
    data: {
      entity_id: entityId,
      old_state: oldState === null ? null : { state: oldState },
      new_state: newState === null ? null : { state: newState },
    },
  };
}

describe("isRelevantChange", () => {
  it("counts real state changes of shown domains", () => {
    expect(isRelevantChange(stateChanged("automation.licht", "on", "off"))).toBe(true);
    expect(isRelevantChange(stateChanged("input_boolean.gaeste", "off", "on"))).toBe(true);
  });

  it("ignores attribute-only changes and domains the list does not show", () => {
    expect(isRelevantChange(stateChanged("automation.licht", "on", "on"))).toBe(false);
    expect(isRelevantChange(stateChanged("sensor.temperatur", "20.1", "20.2"))).toBe(false);
    expect(isRelevantChange(stateChanged("light.terrasse", "off", "on"))).toBe(false);
  });

  it("counts created and removed entities", () => {
    expect(isRelevantChange(stateChanged("script.neu", null, "off"))).toBe(true);
    expect(isRelevantChange(stateChanged("script.alt", "off", null))).toBe(true);
  });

  it("always counts registry changes and ignores other event types", () => {
    expect(isRelevantChange({ event_type: "category_registry_updated", data: {} })).toBe(true);
    expect(isRelevantChange({ event_type: "call_service", data: {} })).toBe(false);
  });

  it("counts the end of HA's start: until then the lists keep what has no state yet", () => {
    expect(isRelevantChange({ event_type: "homeassistant_started", data: {} })).toBe(true);
  });
});

describe("password helpers", () => {
  const PIN = "input_text.pin";
  const changed = (before: [string, string], after: [string, string]): HaEvent => ({
    event_type: "state_changed",
    data: {
      entity_id: PIN,
      old_state: { state: before[0], attributes: { mode: before[1] } },
      new_state: { state: after[0], attributes: { mode: after[1] } },
    },
  });

  it("sends that the value is hidden, never the value", () => {
    const state = liveStateOf(changed(["0000", "password"], ["1234", "password"]));

    expect(state).toEqual({
      entityId: PIN,
      state: "",
      isStateHidden: true,
      unit: null,
      deviceClass: null,
    });
    expect(liveStateOf(changed(["a", "text"], ["b", "text"]))).toMatchObject({ state: "b" });
  });

  it("counts a change of the mode alone: the lists must hide the value at once", () => {
    expect(isRelevantChange(changed(["1234", "text"], ["1234", "password"]))).toBe(true);
    expect(isRelevantChange(changed(["1234", "password"], ["1234", "text"]))).toBe(true);
    expect(isRelevantChange(changed(["1234", "password"], ["1234", "password"]))).toBe(false);
  });
});

describe("changesGroupClasses", () => {
  type Side = { state: string; attributes?: Record<string, unknown> } | null;
  const changed = (entityId: string, before: Side, after: Side): HaEvent => ({
    event_type: "state_changed",
    data: { entity_id: entityId, old_state: before, new_state: after },
  });
  const members = ["binary_sensor.flur", "binary_sensor.kueche"];

  it("counts a group that got other members, whatever its domain", () => {
    const before = { state: "off", attributes: { entity_id: members } };
    const after = { state: "off", attributes: { entity_id: [...members, "binary_sensor.bad"] } };

    expect(changesGroupClasses(changed("binary_sensor.melder", before, after))).toBe(true);
    expect(changesGroupClasses(changed("group.melder", before, after))).toBe(true);
  });

  it("counts a group that shows no members while it reloads or is unavailable, and its return", () => {
    const shown = { state: "off", attributes: { entity_id: members } };
    const silent = { state: "unavailable", attributes: { restored: true } };

    expect(changesGroupClasses(changed("binary_sensor.melder", shown, silent))).toBe(true);
    expect(changesGroupClasses(changed("binary_sensor.melder", silent, shown))).toBe(true);
  });

  it("counts another device class, and an entity that got a state or lost it", () => {
    const motion = { state: "off", attributes: { device_class: "motion" } };
    const door = { state: "off", attributes: { device_class: "door" } };

    expect(changesGroupClasses(changed("binary_sensor.flur", motion, door))).toBe(true);
    expect(changesGroupClasses(changed("binary_sensor.flur", motion, { state: "off" }))).toBe(true);
    expect(changesGroupClasses(changed("binary_sensor.flur", null, motion))).toBe(true);
    expect(changesGroupClasses(changed("binary_sensor.flur", motion, null))).toBe(true);
  });

  it("does not count a new value alone: a member or its group turning on reads nothing again", () => {
    const off = { state: "off", attributes: { device_class: "motion" } };
    const on = { state: "on", attributes: { device_class: "motion" } };
    // HA sends a fresh list with every event: the same members in the same order are no change
    const groupOff = { state: "off", attributes: { entity_id: [...members] } };
    const groupOn = { state: "on", attributes: { entity_id: [...members] } };

    expect(changesGroupClasses(changed("binary_sensor.flur", off, on))).toBe(false);
    expect(changesGroupClasses(changed("binary_sensor.melder", groupOff, groupOn))).toBe(false);
    expect(
      changesGroupClasses(changed("sensor.temperatur", { state: "20" }, { state: "21" })),
    ).toBe(false);
  });

  it("counts every change of the entity registry, no other registry and no other event", () => {
    expect(changesGroupClasses({ event_type: "entity_registry_updated", data: {} })).toBe(true);
    expect(changesGroupClasses({ event_type: "category_registry_updated", data: {} })).toBe(false);
    expect(changesGroupClasses({ event_type: "area_registry_updated", data: {} })).toBe(false);
    expect(changesGroupClasses({ event_type: "call_service", data: {} })).toBe(false);
  });
});

type RunAttributes = { current?: number; last_triggered?: string | null };

/** A state_changed of an automation or script, its state and run attributes before and after. */
function runChanged({
  entityId = "automation.licht",
  before,
  after,
  oldState = "on",
  newState = "on",
}: {
  entityId?: string;
  before: RunAttributes;
  after: RunAttributes;
  oldState?: string;
  newState?: string;
}): HaEvent {
  return {
    event_type: "state_changed",
    data: {
      entity_id: entityId,
      old_state: { state: oldState, attributes: { friendly_name: "Licht", ...before } },
      new_state: { state: newState, attributes: { friendly_name: "Licht", ...after } },
    },
  };
}

describe("runEntityOf", () => {
  // As HA 2025.8.0 and 2026.12.2 sent them in the lab (Session 38): start, then end two seconds later
  const start = runChanged({
    before: { current: 0, last_triggered: null },
    after: { current: 1, last_triggered: "2026-12-13T21:13:32.952700+00:00" },
  });
  const end = runChanged({
    before: { current: 1, last_triggered: "2026-12-13T21:13:32.952700+00:00" },
    after: { current: 0, last_triggered: "2026-12-13T21:13:32.952700+00:00" },
  });

  it("names the automation whose run started or ended (state stays on)", () => {
    expect(runEntityOf(start)).toBe("automation.licht");
    expect(runEntityOf(end)).toBe("automation.licht");
    expect(isRelevantChange(start)).toBe(false);
  });

  it("names scripts too", () => {
    const event = runChanged({
      entityId: "script.gute_nacht",
      oldState: "off",
      newState: "off",
      before: { current: 0, last_triggered: null },
      after: { current: 0, last_triggered: "2026-12-13T21:13:32.952700+00:00" },
    });
    expect(runEntityOf(event)).toBe("script.gute_nacht");
  });

  it("is no run signal when the state changes too: that reloads everything already", () => {
    const event = runChanged({
      entityId: "script.gute_nacht",
      oldState: "off",
      newState: "on",
      before: { current: 0 },
      after: { current: 1 },
    });
    expect(runEntityOf(event)).toBeNull();
    expect(isRelevantChange(event)).toBe(true);
  });

  it("ignores other attributes, other domains, created or removed entities and other events", () => {
    const renamed = runChanged({ before: { current: 0 }, after: { current: 0 } });
    expect(runEntityOf(renamed)).toBeNull();
    expect(
      runEntityOf(
        runChanged({
          entityId: "input_boolean.gaeste",
          before: { current: 0 },
          after: { current: 1 },
        }),
      ),
    ).toBeNull();
    expect(runEntityOf(stateChanged("automation.neu", null, "on"))).toBeNull();
    expect(runEntityOf({ event_type: "category_registry_updated", data: {} })).toBeNull();
  });
});

describe("liveStateOf (0.17-Fund 12)", () => {
  const changed = (entityId: string, newState: unknown): HaEvent => ({
    event_type: "state_changed",
    data: { entity_id: entityId, old_state: null, new_state: newState },
  });

  it("takes the state and the short attributes the list shows, of every domain", () => {
    const event = changed("event.somrig_action", {
      state: "2026-12-13T22:47:05.000+00:00",
      attributes: {
        event_type: "2_short_release",
        event_types: ["1_short_release"],
        friendly_name: "Action",
      },
    });

    expect(liveStateOf(event)).toEqual({
      entityId: "event.somrig_action",
      state: "2026-12-13T22:47:05.000+00:00",
      unit: null,
      deviceClass: null,
      eventType: "2_short_release",
      events: [{ eventType: "2_short_release", values: {} }],
    });
    expect(
      liveStateOf(
        changed("sensor.temperatur", {
          state: "21.3",
          attributes: { unit_of_measurement: "°C", device_class: "temperature" },
        }),
      ),
    ).toEqual({
      entityId: "sensor.temperatur",
      state: "21.3",
      unit: "°C",
      deviceClass: "temperature",
    });
  });

  it("cuts long texts and leaves out lists, numbers and anything not short text", () => {
    const state = liveStateOf(
      changed("sensor.lang", {
        state: "x".repeat(400),
        attributes: { unit_of_measurement: "u".repeat(300), device_class: ["a"], event_type: 5 },
      }),
    );

    expect(state?.state).toHaveLength(255);
    expect(state?.unit).toHaveLength(100);
    expect(state?.deviceClass).toBeNull();
    expect(state).not.toHaveProperty("eventType");
  });

  it("names the last event only for event entities, like the entity list (finding 11)", () => {
    const sensor = liveStateOf(
      changed("sensor.knopf", { state: "1", attributes: { event_type: "press" } }),
    );
    const empty = liveStateOf(
      changed("event.knopf", { state: "unknown", attributes: { event_type: "" } }),
    );
    const long = liveStateOf(
      changed("event.knopf", { state: "2026-12-14", attributes: { event_type: "e".repeat(300) } }),
    );

    expect(sensor).not.toHaveProperty("eventType");
    expect(empty).not.toHaveProperty("eventType");
    expect(long?.eventType).toHaveLength(100);
  });

  it("says nothing for a removed entity or other events", () => {
    expect(liveStateOf(changed("sensor.weg", null))).toBeNull();
    expect(liveStateOf({ event_type: "entity_registry_updated", data: {} })).toBeNull();
  });
});

describe("event values in the live updates (0.17.0, Fund 18)", () => {
  const pressed = (state: string, attributes: Record<string, unknown>): HaEvent => ({
    event_type: "state_changed",
    data: { entity_id: "event.dimmer_action", old_state: null, new_state: { state, attributes } },
  });

  it("sends what an event brought besides its kind, by the rules of the entity list", () => {
    const state = liveStateOf(
      pressed("2026-12-14T20:00:00.000+00:00", {
        event_type: "press_release",
        event_types: ["press_release"],
        friendly_name: "Dimmer Action",
        device_class: "button",
        button: "up",
        duration: 3,
        list: ["a"],
      }),
    );

    expect(state?.eventValues).toEqual({ button: "up" });
    expect(state?.events).toEqual([{ eventType: "press_release", values: { button: "up" } }]);
  });

  it("sends nothing that opens something, neither as the last values nor with the event", () => {
    const state = liveStateOf(
      pressed("2026-12-14T20:00:00.000+00:00", {
        event_type: "ding",
        access_token: "abc",
        snapshot: "/api/x?token=abc",
        button: "up",
      }),
    );

    expect(state?.eventValues).toEqual({ button: "up" });
    expect(state?.events).toEqual([{ eventType: "ding", values: { button: "up" } }]);
  });

  it("caps the values: at most ten, none longer than 255 (then the event has none)", () => {
    const many = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`key${index}`, "v"]));
    const crowded = liveStateOf(pressed("2026-12-14", { event_type: "press", ...many }));
    const long = liveStateOf(
      pressed("2026-12-14", { event_type: "press", button: "x".repeat(300) }),
    );

    expect(Object.keys(crowded?.eventValues ?? {})).toHaveLength(10);
    expect(long).not.toHaveProperty("eventValues");
    expect(long?.events).toEqual([{ eventType: "press", values: {} }]);
  });

  it("is no event when the entity drops out, and never for other domains", () => {
    const gone = liveStateOf(pressed("unavailable", { event_type: "press", button: "up" }));
    const sensor = liveStateOf({
      event_type: "state_changed",
      data: {
        entity_id: "sensor.x",
        old_state: null,
        new_state: { state: "1", attributes: { event_type: "press", button: "up" } },
      },
    });

    expect(gone).not.toHaveProperty("events");
    expect(sensor).not.toHaveProperty("events");
    expect(sensor).not.toHaveProperty("eventValues");
  });

  it("keeps every event of one batch, the newest last, at most ten", () => {
    const press = liveStateOf(
      pressed("2026-12-14T20:00:00Z", { event_type: "press", button: "up" }),
    );
    const release = liveStateOf(
      pressed("2026-12-14T20:00:01Z", { event_type: "press_release", button: "up" }),
    );
    if (!press || !release) throw new Error("no state");

    const merged = mergeLiveStates(press, release);
    expect(merged.state).toBe("2026-12-14T20:00:01Z");
    expect(merged.events?.map((event) => event.eventType)).toEqual(["press", "press_release"]);

    let many = press;
    for (let index = 0; index < 20; index += 1) many = mergeLiveStates(many, release);
    expect(many.events).toHaveLength(LIVE_EVENTS_MAX);
    expect(mergeLiveStates(undefined, release)).toBe(release);
  });
});
