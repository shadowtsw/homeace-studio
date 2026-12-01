import { describe, expect, it } from "vitest";

import type { BlockChip, EditorCatalog, Flow } from "@/types/editor";

import { blockTypes, newBlock } from "../blockTypes";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts: FlowTexts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value) => `${value} %`,
  offset: {
    none: "Kein Versatz",
    before: (value) => `${value} vorher`,
    after: (value) => `${value} nachher`,
  },
  behaviors: {},
  titles: {
    tag: "Tag",
    conversation: "Satz",
    persistent_notification: "Anhaltende Benachrichtigung",
    zone: "In Zone",
    zone_trigger: "Zone",
    calendar: "Kalender",
    geo_location: "Geolokalisierung",
    unknown: "Unbekannter Baustein",
  },
  labels: {
    tag_id: "Tag",
    device: "Gerät",
    command: "Satz",
    notification_id: "Benachrichtigungs-ID",
    update_type: "Art der Aktualisierung",
    source: "Quelle",
    zone: "Zone",
    event: "Ereignis",
    calendar_event: "Termin",
    offset: "Versatz",
  },
  choices: {
    start: "Start",
    zone_enter: "Betreten",
    zone_leave: "Verlassen",
    geo_location_enter: "Betreten",
    geo_location_leave: "Verlassen",
    calendar_start: "Terminbeginn",
    calendar_end: "Terminende",
    persistent_notification_added: "hinzugefügt",
    persistent_notification_removed: "entfernt",
    persistent_notification_current: "aktuell",
    persistent_notification_updated: "aktualisiert",
  },
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
};

const NAMES = {
  "person.mara": "Mara",
  "device_tracker.auto": "Auto",
  "zone.home": "Zuhause",
  "calendar.muell": "Müll",
};
const TAGS = { "tag-1": "Küchentür", "tag-2": "Schreibtisch" };

const blockOf = (trigger: Record<string, unknown>, catalog: EditorCatalog | null = null) => {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config: { triggers: [trigger] },
    entityNames: NAMES,
    isEditable: true,
  };
  const targetNames = { floors: {}, labels: {}, tags: TAGS };

  return toDisplayFlow({ flow, catalog, texts, targetNames }).triggers[0];
};

const chipsOf = (trigger: Record<string, unknown>): BlockChip[] => blockOf(trigger)?.chips ?? [];
const readOf = (trigger: Record<string, unknown>): (string | undefined)[][] =>
  chipsOf(trigger).map((chip) => [chip.label, chip.text]);
const chipOf = (trigger: Record<string, unknown>, label: string): BlockChip | undefined =>
  chipsOf(trigger).find((chip) => chip.label === label);

describe("trigger: tag", () => {
  it("shows tags by name, and picks from those there are", () => {
    const trigger = { trigger: "tag", tag_id: "tag-1" };

    expect(blockOf(trigger)?.title).toBe("Tag");
    expect(readOf(trigger)).toEqual([["Tag", "Küchentür"]]);
    expect(chipOf(trigger, "Tag")?.edit).toMatchObject({
      path: ["triggers", 0, "tag_id"],
      value: "tag-1",
      editor: { type: "values", suggestions: ["tag-1", "tag-2"], names: TAGS },
      isRemovable: false,
    });
  });

  it("shows several, and one without a name by its ID", () => {
    expect(readOf({ trigger: "tag", tag_id: ["tag-1", "tag-9"] })).toEqual([
      ["Tag", "Küchentür, tag-9"],
    ]);
  });

  it("shows the devices, but does not change them", () => {
    const trigger = { platform: "tag", tag_id: "tag-1", device_id: ["abc", "def"] };

    expect(readOf(trigger)).toEqual([
      ["Tag", "Küchentür"],
      ["Gerät", "abc, def"],
    ]);
    expect(chipOf(trigger, "Gerät")?.edit).toBeUndefined();
  });

  it("asks for the tag of a new block", () => {
    expect(chipsOf({ trigger: "tag" })).toMatchObject([{ text: "Tag", isMissing: true }]);
    expect(chipsOf({ trigger: "tag", tag_id: "" })).toMatchObject([{ isMissing: true }]);
  });
});

describe("trigger: conversation", () => {
  it("shows one sentence or several, typed one below the other", () => {
    const trigger = { trigger: "conversation", command: ["licht an", "licht [jetzt] (an|ein)"] };

    expect(blockOf(trigger)?.title).toBe("Satz");
    expect(readOf(trigger)).toEqual([["Satz", "licht an, licht [jetzt] (an|ein)"]]);
    expect(chipOf(trigger, "Satz")?.edit).toMatchObject({
      path: ["triggers", 0, "command"],
      editor: { type: "rows", input: "text", names: {}, isSentence: true },
      isRemovable: false,
    });
  });

  it("is no template, even with two braces", () => {
    const { edit } = chipOf({ trigger: "conversation", command: "sag {{name}}" }, "Satz") ?? {};

    expect(edit?.editor.type).toBe("rows");
  });
});

describe("trigger: persistent_notification", () => {
  it("shows which one and what happens to it", () => {
    const trigger = {
      trigger: "persistent_notification",
      notification_id: "muell",
      update_type: ["added", "updated"],
    };

    expect(blockOf(trigger)?.title).toBe("Anhaltende Benachrichtigung");
    expect(readOf(trigger)).toEqual([
      ["Benachrichtigungs-ID", "muell"],
      ["Art der Aktualisierung", "hinzugefügt, aktualisiert"],
    ]);
    expect(chipOf(trigger, "Art der Aktualisierung")?.edit).toMatchObject({
      editor: {
        type: "choice",
        isMultiple: true,
        options: [
          { value: "added", label: "hinzugefügt" },
          { value: "removed", label: "entfernt" },
          { value: "current", label: "aktuell" },
          { value: "updated", label: "aktualisiert" },
        ],
      },
      isRemovable: true,
    });
  });

  it("offers what is not set, also an empty ID as HA's editor leaves it", () => {
    const addable = (trigger: Record<string, unknown>) =>
      blockOf({ trigger: "persistent_notification", ...trigger })?.addable.map(
        (edit) => edit.path[2],
      );

    expect(addable({})).toEqual(["notification_id", "update_type"]);
    expect(addable({ notification_id: "", update_type: ["added"] })).toEqual(["notification_id"]);
  });
});

describe("trigger: zone", () => {
  const trigger = { trigger: "zone", entity_id: "person.mara", zone: "zone.home", event: "leave" };

  it("shows who, which zone, and whether they enter or leave", () => {
    expect(blockOf(trigger)?.title).toBe("Zone");
    expect(readOf(trigger)).toEqual([
      [undefined, "Mara"],
      ["Zone", "Zuhause"],
      ["Ereignis", "Verlassen"],
    ]);
    expect(chipsOf(trigger)[0]?.edit?.editor).toMatchObject({
      type: "entity",
      domains: ["person", "device_tracker"],
      isMultiple: true,
    });
  });

  it("takes one zone only, as HA does", () => {
    expect(chipOf(trigger, "Zone")?.edit?.editor).toEqual({
      type: "entity",
      domains: ["zone"],
      isMultiple: false,
    });
  });

  it("says what HA takes when the event is not set, and leaves it unset", () => {
    const { event: _event, ...rest } = trigger;
    const chip = chipOf(rest, "Ereignis");

    expect(chip?.text).toBe("Betreten");
    expect(chip?.edit).toMatchObject({ value: undefined, fallback: "enter", isRemovable: false });
  });

  it("reads and writes the fields under options, where HA takes them, too", () => {
    const { trigger: kind, ...options } = trigger;
    const inOptions = { trigger: kind, options };

    expect(readOf(inOptions)).toEqual(readOf(trigger));
    expect(chipsOf(inOptions).map((chip) => chip.edit?.path)).toEqual([
      ["triggers", 0, "options", "entity_id"],
      ["triggers", 0, "options", "zone"],
      ["triggers", 0, "options", "event"],
    ]);
  });

  it("keeps what is mixed as an unknown block: HA refuses it", () => {
    const mixed = { trigger: "zone", entity_id: "person.mara", options: { zone: "zone.home" } };

    expect(blockOf(mixed)?.isUnknown).toBe(true);
  });

  it("asks for what is missing", () => {
    expect(chipsOf({ trigger: "zone" }).map((chip) => [chip.text, chip.isMissing])).toEqual([
      ["Entität", true],
      ["Betreten", undefined],
      ["Zone", true],
    ]);
  });
});

describe("trigger: calendar", () => {
  it("shows the calendar, start or end, and how far from it", () => {
    const trigger = {
      trigger: "calendar",
      entity_id: "calendar.muell",
      event: "end",
      offset: "-00:15:00",
    };

    expect(blockOf(trigger)?.title).toBe("Kalender");
    expect(readOf(trigger)).toEqual([
      [undefined, "Müll"],
      ["Termin", "Terminende"],
      ["Versatz", "15 min vorher"],
    ]);
    expect(chipsOf(trigger)[0]?.edit?.editor).toMatchObject({
      domains: ["calendar"],
      isMultiple: false,
    });
    expect(chipOf(trigger, "Versatz")?.edit?.editor).toEqual({
      type: "duration",
      sign: "offset",
      hasDays: true,
    });
  });

  it("calls the start of an appointment by its own word, not Home Assistant's start", () => {
    expect(readOf({ trigger: "calendar", entity_id: "calendar.muell" })).toEqual([
      [undefined, "Müll"],
      ["Termin", "Terminbeginn"],
    ]);
  });

  it.each([
    ["not set", {}],
    ["0", { offset: "0" }],
    ["00:00:00", { offset: "00:00:00" }],
  ])("keeps an offset of zero out of the sentence: %s", (_, offset) => {
    const block = blockOf({ trigger: "calendar", entity_id: "calendar.muell", ...offset });

    expect(block?.chips.map((chip) => chip.label)).toEqual([undefined, "Termin"]);
    expect(block?.defaults.map((chip) => [chip.label, chip.text])).toEqual([
      ["Versatz", "Kein Versatz"],
    ]);
  });

  it("counts days on their own, as HA's editor does", () => {
    const offset = { days: -1, hours: 0, minutes: 0, seconds: 0 };

    expect(
      chipOf({ trigger: "calendar", entity_id: "calendar.muell", offset }, "Versatz")?.text,
    ).toBe("1 d vorher");
  });

  it("has its offset under options where the others are", () => {
    const block = blockOf({ trigger: "calendar", options: { entity_id: "calendar.muell" } });

    expect(block?.defaults[0]?.edit?.path).toEqual(["triggers", 0, "options", "offset"]);
  });
});

describe("trigger: geo_location", () => {
  it("shows the source, the zone and the event", () => {
    const trigger = {
      trigger: "geo_location",
      source: "demo",
      zone: "zone.home",
      event: "enter",
    };

    expect(blockOf(trigger)?.title).toBe("Geolokalisierung");
    expect(readOf(trigger)).toEqual([
      ["Quelle", "demo"],
      ["Zone", "Zuhause"],
      ["Ereignis", "Betreten"],
    ]);
    expect(chipOf(trigger, "Zone")?.edit?.editor).toMatchObject({ isMultiple: false });
  });
});

describe("adding them", () => {
  const entry = { name: "x", description: null, target: null, fields: {} };
  const keysFor = (triggers: EditorCatalog["triggers"] | null): string[] =>
    blockTypes({
      section: "trigger",
      catalog: triggers && { triggers, conditions: {}, actions: {} },
      titles: texts.titles,
    })
      .filter((type) => type.isClassic)
      .map((type) => type.key);

  it("offers all of them where HA has nothing newer", () => {
    expect(keysFor(null)).toEqual(
      expect.arrayContaining([
        "tag",
        "conversation",
        "persistent_notification",
        "zone",
        "calendar",
        "geo_location",
      ]),
    );
  });

  it("leaves out those HA has a successor for, as its own menu does", () => {
    const keys = keysFor({ "zone.entered": entry, "calendar.event_started": entry });

    expect(keys).not.toContain("zone");
    expect(keys).not.toContain("calendar");
    expect(keys).toContain("geo_location");
  });

  it("starts like HA's own editor, and leaves what has to be chosen", () => {
    const started = (key: string) => {
      const type = { key, label: key, icon: "", isClassic: true };
      return newBlock({ section: "trigger", type, catalog: null });
    };

    expect(started("tag")).toEqual({ trigger: "tag" });
    expect(started("conversation")).toEqual({ trigger: "conversation" });
    expect(started("persistent_notification")).toEqual({
      trigger: "persistent_notification",
      update_type: ["added", "removed"],
    });
    expect(started("zone")).toEqual({ trigger: "zone", event: "enter" });
    expect(started("calendar")).toEqual({ trigger: "calendar", event: "start" });
    expect(started("geo_location")).toEqual({ trigger: "geo_location", event: "enter" });
  });
});

describe("what is not theirs stays", () => {
  it("is still HA's start and the zone condition", () => {
    expect(readOf({ trigger: "homeassistant", event: "start" })).toEqual([["Ereignis", "Start"]]);

    const flow: Flow = {
      entityId: "automation.x",
      kind: "automation",
      config: { conditions: [{ condition: "zone", entity_id: "person.mara", zone: "zone.home" }] },
      entityNames: NAMES,
      isEditable: true,
    };
    const [block] = toDisplayFlow({ flow, catalog: null, texts }).conditions;

    expect(block?.title).toBe("In Zone");
    expect(block?.chips.map((chip) => chip.label)).toEqual([undefined, "Zone"]);
    expect(block?.chips[1]?.edit?.editor).toMatchObject({ isMultiple: true });
  });
});
