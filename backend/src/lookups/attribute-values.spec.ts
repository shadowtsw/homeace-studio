import {
  ATTRIBUTE_NAME_MAX_LENGTH,
  ATTRIBUTES_MAX,
  attributeValuesOf,
  scheduleExtraNames,
} from "./attribute-values";

describe("attributeValuesOf", () => {
  it("passes on texts, numbers and yes/no, and leaves out lists and objects", () => {
    const attributes = {
      elevation: 12.4,
      rising: false,
      next_rising: "2026-12-30T08:12:00+01:00",
      modes: ["a"],
      extra: { a: 1 },
    };

    expect(attributeValuesOf({ attributes })).toEqual([
      { name: "elevation", value: 12.4 },
      { name: "rising", value: false },
      { name: "next_rising", value: "2026-12-30T08:12:00+01:00" },
    ]);
  });

  it("keeps one without a value right now, but not what is a list otherwise", () => {
    const attributes = { brightness: null, rgb_color: null, hs_color: null };

    expect(attributeValuesOf({ attributes })).toEqual([{ name: "brightness", value: null }]);
  });

  it("never passes on what opens a camera or a picture", () => {
    // A media player whose cover comes from outside, as HA describes it
    const attributes = {
      access_token: "x",
      token: "x",
      entity_picture: "https://example.org/cover.jpg",
      entity_picture_local: "/api/media_player_proxy/media_player.x?token=x&cache=1",
      Access_Token: "x",
      api_key: "x",
      stream: "rtsp://admin:x@192.0.2.4/live",
      media_title: "Song",
    };

    expect(attributeValuesOf({ attributes, alsoNamed: ["token", "password"] })).toEqual([
      { name: "media_title", value: "Song" },
    ]);
  });

  it("adds names of other times without a value, each once", () => {
    const attributes = { modus: "arbeiten", liste: [1] };

    expect(attributeValuesOf({ attributes, alsoNamed: ["modus", "helligkeit", "liste"] })).toEqual([
      { name: "modus", value: "arbeiten" },
      { name: "helligkeit", value: null },
    ]);
  });

  it("cuts long texts, leaves out long names and stops at the limit", () => {
    const many = Object.fromEntries(
      Array.from({ length: ATTRIBUTES_MAX + 50 }, (_, index) => [`a${index}`, index]),
    );
    const longName = "n".repeat(ATTRIBUTE_NAME_MAX_LENGTH + 1);

    expect(attributeValuesOf({ attributes: many })).toHaveLength(ATTRIBUTES_MAX);
    expect(
      attributeValuesOf({ attributes: { "": 1, [longName]: 1, text: "x".repeat(300) } }),
    ).toEqual([{ name: "text", value: `${"x".repeat(255)}…` }]);
  });

  it("answers with nothing for an entity without attributes", () => {
    expect(attributeValuesOf({ attributes: undefined })).toEqual([]);
  });

  it("takes a name like __proto__ as any other name", () => {
    const attributes = JSON.parse('{ "__proto__": "x", "constructor": 1 }') as unknown;

    expect(attributeValuesOf({ attributes })).toEqual([
      { name: "__proto__", value: "x" },
      { name: "constructor", value: 1 },
    ]);
  });
});

describe("scheduleExtraNames", () => {
  const entityId = "schedule.light_plan";

  it("names the extras of all blocks once, without lists", () => {
    const week = {
      monday: [
        { from: "03:00:00", to: "03:15:00", data: { modus: "nacht", helligkeit: 10 } },
        { from: "05:00:00", to: "06:00:00" },
      ],
      sunday: [{ from: "05:00:00", to: "06:00:00", data: { modus: "tag", liste: [1] } }],
    };

    expect(scheduleExtraNames({ answer: { response: { [entityId]: week } }, entityId })).toEqual([
      "modus",
      "helligkeit",
    ]);
  });

  it.each([null, {}, { response: null }, { response: { [entityId]: { monday: "x" } } }])(
    "finds none in %j",
    (answer) => {
      expect(scheduleExtraNames({ answer, entityId })).toEqual([]);
    },
  );
});
