import type { HaEvent } from "../ha/ha.types";
import { isSwitchOnly } from "./switch-only";

type Side = [state: string, attributes: Record<string, unknown>] | null;

const sideOf = (side: Side) => side && { state: side[0], attributes: side[1] };
const change = (entityId: string, before: Side, after: Side): HaEvent => ({
  event_type: "state_changed",
  data: { entity_id: entityId, old_state: sideOf(before), new_state: sideOf(after) },
});

// As HA 2026.12.3 sent them (Session 289): every kind saved, reloaded and switched
const AUTOMATION = { id: "a1", last_triggered: null, mode: "single", current: 0 };
const RESTORED = { restored: true, id: "a1", supported_features: 0 };
const TIMER = { duration: "0:02:00", editable: true, last_transition: null, restore: true };
const DATE = { has_date: true, has_time: true, year: 2026, month: 12, day: 28, timestamp: 1 };

describe("isSwitchOnly", () => {
  it.each<[string, HaEvent]>([
    [
      "an automation turned off",
      change("automation.a", ["on", AUTOMATION], ["off", { ...AUTOMATION }]),
    ],
    [
      "a script starts",
      change(
        "script.s",
        ["off", { last_triggered: null, mode: "single", current: 0 }],
        ["on", { last_triggered: "2026-12-28T10:54:14+00:00", mode: "single", current: 1 }],
      ),
    ],
    [
      "a script ends",
      change(
        "script.s",
        ["on", { mode: "single", current: 1, last_action: "delay 0:00:02" }],
        ["off", { mode: "single", current: 0 }],
      ),
    ],
    [
      "a scene is applied, its lamps in a fresh list",
      change(
        "scene.s",
        ["unknown", { entity_id: ["light.a", "light.b"] }],
        ["2026-12-28T10:54:53+00:00", { entity_id: ["light.a", "light.b"] }],
      ),
    ],
    [
      "a switch",
      change("input_boolean.b", ["off", { editable: true }], ["on", { editable: true }]),
    ],
    [
      "an option picked",
      change(
        "input_select.s",
        ["A", { options: ["A", "B"], editable: true }],
        ["B", { options: ["A", "B"], editable: true }],
      ),
    ],
    [
      "a date set",
      change(
        "input_datetime.d",
        ["2026-12-28 00:00:00", DATE],
        ["2026-05-05 05:05:05", { ...DATE, month: 5, day: 5, timestamp: 2 }],
      ),
    ],
    [
      "a timer started",
      change(
        "timer.t",
        ["idle", TIMER],
        [
          "active",
          { ...TIMER, last_transition: "started", finishes_at: "2026-12-28", remaining: "0:02:00" },
        ],
      ),
    ],
  ])("%s", (_name, event) => {
    expect(isSwitchOnly(event)).toBe(true);
  });

  it.each<[string, HaEvent]>([
    [
      "a saved automation goes",
      change("automation.a", ["on", AUTOMATION], ["unavailable", RESTORED]),
    ],
    [
      "a saved automation comes back",
      change("automation.a", ["unavailable", RESTORED], ["on", AUTOMATION]),
    ],
    [
      "unavailable, whatever else is the same",
      change("scene.s", ["unknown", {}], ["unavailable", {}]),
    ],
    [
      "back from unavailable, whatever else is the same",
      change("scene.s", ["unavailable", {}], ["unknown", {}]),
    ],
    ["a new one", change("automation.a", null, ["on", AUTOMATION])],
    ["a deleted one", change("automation.a", ["on", AUTOMATION], null)],
    [
      "a mode saved together with a switch",
      change("automation.a", ["on", AUTOMATION], ["off", { ...AUTOMATION, mode: "queued" }]),
    ],
    [
      "a new name",
      change("input_boolean.b", ["off", { friendly_name: "A" }], ["on", { friendly_name: "B" }]),
    ],
    [
      "the picked option is gone",
      change("input_select.s", ["A", { options: ["A", "B"] }], ["unknown", { options: ["B"] }]),
    ],
    [
      "a lower limit",
      change("input_number.n", ["50.0", { min: 0, max: 100 }], ["40.0", { min: 0, max: 40 }]),
    ],
    [
      "only a date from now on",
      change(
        "input_datetime.d",
        ["05:05:05", { has_date: false }],
        ["2026-05-05", { has_date: true }],
      ),
    ],
    [
      "other times of a schedule: it turns on and names its next event, as when its time comes",
      change("schedule.s", ["off", { next_event: null }], ["on", { next_event: "2026-12-28" }]),
    ],
    [
      "a value HomeAce does not know",
      change("input_boolean.b", ["off", {}], ["on", { something_new: 1 }]),
    ],
    [
      "a value that is no plain one, even when it looks the same",
      change("scene.s", ["unknown", { extra: { a: 1 } }], ["2026", { extra: { a: 1 } }]),
    ],
    ["a domain HomeAce does not know", change("light.l", ["off", {}], ["on", {}])],
    [
      "an event without attributes",
      {
        event_type: "state_changed",
        data: { entity_id: "scene.s", old_state: { state: "a" }, new_state: { state: "b" } },
      },
    ],
    [
      "an event without states",
      { event_type: "state_changed", data: { entity_id: "scene.s", old_state: "a", new_state: 1 } },
    ],
    ["an event that names nobody", { event_type: "state_changed", data: {} }],
    [
      "a change in the registry",
      {
        event_type: "entity_registry_updated",
        data: { action: "update", entity_id: "automation.a", changes: { options: {} } },
      },
    ],
    ["HA has started", { event_type: "homeassistant_started", data: {} }],
  ])("a real change: %s", (_name, event) => {
    expect(isSwitchOnly(event)).toBe(false);
  });
});
