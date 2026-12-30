import { describe, expect, it } from "vitest";

import { readLiveStates } from "../liveStates";

describe("readLiveStates (0.17-Fund 12)", () => {
  it("reads that a value is hidden, only from a plain true", () => {
    const pin = { entityId: "input_text.pin", state: "", unit: null, deviceClass: null };
    const { states } = readLiveStates({
      states: [
        { ...pin, isStateHidden: true },
        { ...pin, isStateHidden: "yes" },
      ],
    });

    expect(states).toEqual([{ ...pin, isStateHidden: true }, pin]);
  });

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

describe("event values in the live states (0.17.0, Fund 18)", () => {
  it("reads the values and the events of a batch into fresh objects, within the limits", () => {
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`k${index}`, "v"]));
    const events = Array.from({ length: 14 }, (_, index) => ({
      eventType: `e${index}`,
      values: { button: "up" },
    }));
    const [state] = readLiveStates({
      states: [
        {
          entityId: "event.dimmer_action",
          state: "2026-12-14T20:00:00Z",
          unit: null,
          deviceClass: "button",
          eventType: "press",
          eventValues: { ...many, level: 3 },
          events: [...events, "junk", { eventType: 5, values: {} }],
        },
      ],
      isTrimmed: false,
    }).states;

    expect(Object.keys(state?.eventValues ?? {})).toHaveLength(10);
    expect(state?.eventValues).not.toHaveProperty("level");
    // The newest ten entries; what is no event is dropped
    expect(state?.events?.map((event) => event.eventType)).toEqual([
      "e6",
      "e7",
      "e8",
      "e9",
      "e10",
      "e11",
      "e12",
      "e13",
    ]);
  });

  it("drops an event whose value is too long, and values of any other shape", () => {
    const [state] = readLiveStates({
      states: [
        {
          entityId: "event.x",
          state: "t",
          eventValues: ["button"],
          events: [{ eventType: "press", values: { button: "x".repeat(256) } }],
        },
      ],
    }).states;

    expect(state).not.toHaveProperty("eventValues");
    expect(state).not.toHaveProperty("events");
  });
});
