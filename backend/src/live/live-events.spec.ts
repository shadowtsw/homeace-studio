import type { HaEvent } from "../ha/ha.types";
import { isRelevantChange, liveStateOf, runEntityOf } from "./live-events";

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
