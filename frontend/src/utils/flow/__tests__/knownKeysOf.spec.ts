import { describe, expect, it } from "vitest";

import type { EntityOption } from "@/types/editor";

import { knownKeysOf, type EventValueHistory } from "../eventValues";

const entity = (extra: Partial<EntityOption> = {}) =>
  ({ entityId: "event.hallway_switch_action", domain: "event", ...extra }) as EntityOption;

const history = (types: EventValueHistory["types"]): EventValueHistory => ({
  entityId: "event.hallway_switch_action",
  days: 7,
  isTrimmed: false,
  types,
});

describe("knownKeysOf: what an event entity is known to send (0.17.0, Fund 33, review N2)", () => {
  it("knows nothing before the first event", () => {
    expect(knownKeysOf({ entity: entity(), history: null })).toBeNull();
    expect(knownKeysOf({ entity: entity(), history: history([]) })).toBeNull();
  });

  it("knows a wall switch sends no values: its last event brought only the kind (Fund 18)", () => {
    expect(
      knownKeysOf({ entity: entity({ eventType: "2_short_release" }), history: null }),
    ).toEqual([]);
  });

  it("knows it from the history too, when the last event is not known", () => {
    const plain = history([{ eventType: "1_long_press", keys: [], values: [], count: 3 }]);

    expect(knownKeysOf({ entity: entity(), history: plain })).toEqual([]);
  });

  it("gives the value names of the last event and the history", () => {
    const dimmer = entity({ eventType: "press", eventValues: { button: "up" } });
    const dial = history([
      { eventType: "rotate", keys: ["direction"], values: [{ direction: "right" }], count: 1 },
    ]);

    expect(knownKeysOf({ entity: dimmer, history: dial })).toEqual(["button", "direction"]);
  });
});
