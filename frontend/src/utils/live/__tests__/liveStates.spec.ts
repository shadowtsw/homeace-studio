import { describe, expect, it } from "vitest";

import { readLiveStates } from "../liveStates";

describe("readLiveStates (0.17-Fund 12)", () => {
  it("builds fresh values from short texts only, cut to their limits", () => {
    const read = readLiveStates({
      states: [
        {
          entityId: "event.somrig_action",
          state: "2026-12-13T22:47:05+00:00",
          unit: null,
          deviceClass: null,
          eventType: "2_short_release",
          extra: "dropped",
        },
        {
          entityId: "sensor.lang",
          state: "x".repeat(400),
          unit: ["no"],
          deviceClass: "d".repeat(150),
        },
        { entityId: 5, state: "1" },
        "kaputt",
      ],
      isTrimmed: true,
    });

    expect(read.isTrimmed).toBe(true);
    expect(read.states[0]).toEqual({
      entityId: "event.somrig_action",
      state: "2026-12-13T22:47:05+00:00",
      unit: null,
      deviceClass: null,
      eventType: "2_short_release",
    });
    expect(read.states[1]?.state).toHaveLength(255);
    expect(read.states[1]?.unit).toBeNull();
    expect(read.states[1]?.deviceClass).toHaveLength(100);
    expect(read.states).toHaveLength(2);
  });

  it("takes at most 300 and nothing from a broken message", () => {
    const many = Array.from({ length: 400 }, (_, index) => ({
      entityId: `sensor.s${index}`,
      state: "1",
    }));
    expect(readLiveStates({ states: many }).states).toHaveLength(300);
    expect(readLiveStates({ states: "x" })).toEqual({ states: [], isTrimmed: false });
  });
});
