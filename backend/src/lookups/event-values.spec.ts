import {
  EVENT_HISTORY_MAX,
  EVENT_HISTORY_VALUES_MAX,
  eventValueHistory,
  eventValuesOf,
} from "./event-values";

const OWN = {
  event_types: ["press", "press_release"],
  friendly_name: "Dimmer Action",
  device_class: "button",
  icon: "mdi:remote",
  entity_picture: "/x.png",
  supported_features: 0,
  assumed_state: false,
  attribution: "Data by",
  restored: true,
};

const row = (s: string, a: Record<string, unknown>) => ({ s, a, lu: 1 });

describe("eventValuesOf (0.17.0, Fund 18)", () => {
  it("takes every attribute that is neither the kind nor one of HA's own, as text", () => {
    expect(eventValuesOf({ ...OWN, event_type: "press", button: "up" })).toEqual({ button: "up" });
    expect(
      eventValuesOf({ ...OWN, event_type: "dial_rotate", direction: "left", speed: "step" }),
    ).toEqual({ direction: "left", speed: "step" });
    // A switch that sends only its kind (IKEA SOMRIG through Zigbee2MQTT) has none
    expect(eventValuesOf({ ...OWN, event_type: "1_short_release" })).toEqual({});
  });

  it("leaves out numbers, lists and objects, and gives a fresh object", () => {
    const attributes = { event_type: "press", button: "up", level: 3, list: ["a"], nested: {} };
    const values = eventValuesOf(attributes);

    expect(values).toEqual({ button: "up" });
    expect(values).not.toBe(attributes);
    expect(eventValuesOf(null)).toEqual({});
    expect(eventValuesOf(["button"])).toEqual({});
  });

  it("refuses an event with a value over 255 characters, and caps keys", () => {
    expect(eventValuesOf({ event_type: "press", button: "x".repeat(256) })).toBeNull();
    expect(eventValuesOf({ event_type: "press", ["k".repeat(101)]: "v" })).toEqual({});
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`k${index}`, "v"]));
    expect(Object.keys(eventValuesOf(many) ?? {})).toHaveLength(10);
  });

  it("leaves out what opens something, without counting it", () => {
    const secrets = Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [`token_${index}`, "abc"]),
    );
    const values = { button: "up", direction: "left", action: "hold", code: "KEY_UP" };

    expect(
      eventValuesOf({ event_type: "press", ...secrets, snapshot: "/api/x?token=abc", ...values }),
    ).toEqual(values);
  });

  it("still refuses the event when such a value is too long", () => {
    expect(
      eventValuesOf({ event_type: "press", access_token: "x".repeat(256), button: "up" }),
    ).toBeNull();
  });
});

describe("eventValueHistory (0.17.0, Fund 18)", () => {
  it("names nothing that opens something, neither as a key nor as a value", () => {
    const rows = [
      row("t1", { ...OWN, event_type: "ding", access_token: "abc1", button: "up" }),
      row("t2", { ...OWN, event_type: "ding", access_token: "abc2", button: "up" }),
    ];

    const history = eventValueHistory({ entityId: "event.door", rows });

    expect(history.types).toEqual([
      { eventType: "ding", keys: ["button"], values: [{ button: "up" }], count: 2 },
    ]);
  });

  it("groups by kind, each set of values once, the most frequent first", () => {
    const rows = [
      row("t1", { ...OWN, event_type: "press", button: "on" }),
      row("t2", { ...OWN, event_type: "press_release", button: "on" }),
      row("t3", { ...OWN, event_type: "press", button: "up" }),
      row("t4", { ...OWN, event_type: "press_release", button: "up" }),
      row("t5", { ...OWN, event_type: "press", button: "up" }),
      row("t6", { ...OWN, event_type: "press_release", button: "up" }),
    ];

    const history = eventValueHistory({ entityId: "event.dimmer", rows });

    expect(history).toEqual({
      entityId: "event.dimmer",
      days: 10,
      isTrimmed: false,
      types: [
        {
          eventType: "press",
          keys: ["button"],
          values: [{ button: "up" }, { button: "on" }],
          count: 3,
        },
        {
          eventType: "press_release",
          keys: ["button"],
          values: [{ button: "up" }, { button: "on" }],
          count: 3,
        },
      ],
    });
  });

  it("keeps pairs together (a dial's direction and speed)", () => {
    const rows = [
      row("t1", { event_type: "dial_rotate", direction: "right", speed: "step" }),
      row("t2", { event_type: "dial_rotate", speed: "step", direction: "right" }),
      row("t3", { event_type: "dial_rotate", direction: "left", speed: "fast" }),
    ];

    const [dial] = eventValueHistory({ entityId: "event.dial", rows }).types;

    expect(dial?.keys).toEqual(["direction", "speed"]);
    expect(dial?.values).toEqual([
      { direction: "right", speed: "step" },
      { direction: "left", speed: "fast" },
    ]);
  });

  it("leaves out rows without an event, without a kind, with a value too long, and junk", () => {
    const rows = [
      row("unavailable", { event_type: "press", button: "gone" }),
      row("unknown", { event_type: null }),
      row("t1", { button: "nokind" }),
      row("t2", { event_type: "press", button: "x".repeat(300) }),
      row("t3", { event_type: "e".repeat(101), button: "up" }),
      "junk",
      null,
      { s: 5, a: { event_type: "press" } },
      row("t4", { event_type: "1_short_release" }),
    ];

    const { types } = eventValueHistory({ entityId: "event.x", rows });

    expect(types).toEqual([{ eventType: "1_short_release", keys: [], values: [], count: 1 }]);
    expect(eventValueHistory({ entityId: "event.x", rows: "nope" }).types).toEqual([]);
  });

  it("reads only the newest events and caps the values per kind", () => {
    const old = Array.from({ length: 30 }, (_, index) =>
      row(`o${index}`, { event_type: "old", button: "b" }),
    );
    const recent = Array.from({ length: EVENT_HISTORY_MAX }, (_, index) =>
      row(`n${index}`, { event_type: "press", button: `b${index}` }),
    );

    const history = eventValueHistory({ entityId: "event.x", rows: [...old, ...recent] });

    expect(history.isTrimmed).toBe(true);
    expect(history.types.map((type) => type.eventType)).toEqual(["press"]);
    expect(history.types[0]?.count).toBe(EVENT_HISTORY_MAX);
    expect(history.types[0]?.values).toHaveLength(EVENT_HISTORY_VALUES_MAX);
  });
});
