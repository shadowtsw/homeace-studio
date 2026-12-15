import { describe, expect, it } from "vitest";

import type { BlockChip, ChipEdit, DisplayBlock, Flow } from "@/types/editor";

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
    before: (duration) => `${duration} vorher`,
    after: (duration) => `${duration} nachher`,
  },
  behaviors: {},
  titles: {},
  labels: {
    from: "von",
    to: "zu",
    not_from: "nicht von",
    not_to: "nicht zu",
    for: "für",
    at: "um",
    above: "über",
    below: "unter",
    state: "ist",
    after: "nach",
    before: "vor",
    after_offset: "Versatz",
    before_offset: "Versatz",
    offset: "Versatz",
    weekday: "Wochentage",
    value_template: "Template",
    event_type: "Ereignistyp",
    zone: "Zone",
    id: "ID",
    hours: "Stunden",
    minutes: "Minuten",
    seconds: "Sekunden",
    wait_template: "Template",
    timeout: "höchstens",
    continue_on_timeout: "bei Zeitüberschreitung fortfahren",
    stop: "Grund",
    error: "wegen eines Fehlers",
    response_variable: "Antwort-Variable",
  },
  choices: { sunset: "Sonnenuntergang", sunrise: "Sonnenaufgang", mon: "Mo", tue: "Di" },
  variants: {
    is: "Ist",
    isNot: "Ist nicht",
    number: "Feste Zahl",
    entity: "Wert einer Entität",
    time: "Feste Uhrzeit",
    timeEntity: "Helfer oder Sensor",
  },
  anyState: "beliebiger Zustand",
  entity: "Entität",
};

const NAMES = {
  "light.a": "Lampe",
  "sensor.grenze": "Grenze",
  "input_datetime.wecker": "Wecker",
  "sensor.naechster_alarm": "Nächster Alarm",
  "zone.home": "Zuhause",
  "zone.work": "Arbeit",
};

type BlockConfig = Record<string, unknown>;

function display(config: Record<string, unknown>) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config,
    entityNames: NAMES,
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: null, texts });
}

function only(blocks: DisplayBlock[]): DisplayBlock {
  const [block] = blocks;
  if (!block) throw new Error("no block");

  return block;
}

const trigger = (raw: BlockConfig) => only(display({ triggers: [raw] }).triggers);
const condition = (raw: BlockConfig) => only(display({ conditions: [raw] }).conditions);
const action = (raw: BlockConfig) => only(display({ actions: [raw] }).actions);

const shown = (chips: BlockChip[]) =>
  chips.map(({ label, text }) => (label ? `${label}: ${text}` : text));

/** The chip of a field, by the end of its place in the config. */
function editOf(block: DisplayBlock, ...place: (string | number)[]): ChipEdit {
  const chips = [...block.chips, ...block.defaults];
  const edits = [...chips.map((chip) => chip.edit), ...block.addable];
  const found = edits.find((edit) => edit?.path.slice(-place.length).join() === place.join());
  if (!found) throw new Error("nothing to edit at " + place.join("."));

  return found;
}

const addable = (block: DisplayBlock) => block.addable.map((edit) => edit.path.slice(2).join("."));

const STATE = { trigger: "state", entity_id: "light.a" };

describe("states", () => {
  it("are edited as one or several, in every form HA has", () => {
    const states = { type: "values", stateOf: { entityIds: ["light.a"] } };

    for (const to of ["on", ["on"], ["on", "off"]]) {
      const block = trigger({ ...STATE, to });

      expect(shown(block.chips).slice(1)).toEqual([`zu: ${[to].flat().join(", ")}`]);
      expect(editOf(block, "to")).toMatchObject({ value: to, editor: { ...states, hasAny: true } });
    }
    for (const state of ["on", ["on"], ["on", "off"]]) {
      const block = condition({ condition: "state", entity_id: "light.a", state });

      expect(editOf(block, "state")).toMatchObject({ value: state, editor: states });
      expect(editOf(block, "state").editor).not.toHaveProperty("hasAny", true);
      expect(editOf(block, "state").isRemovable).toBe(false);
    }
  });

  it("can be turned into their opposite, which HA has in a field of its own", () => {
    for (const [field, variant] of [
      ["to", "is"],
      ["not_to", "isNot"],
    ] as const) {
      const block = trigger({ ...STATE, [field]: ["on"] });
      const edit = editOf(block, field);

      expect(edit.variant).toBe(variant);
      expect(edit.variants?.map(({ key, label, path }) => [key, label, path.slice(2)])).toEqual([
        ["is", "Ist", ["to"]],
        ["isNot", "Ist nicht", ["not_to"]],
      ]);
      // HA takes only one of the two
      expect(addable(block)).toEqual(["attribute", "from", "for"]);
    }
  });

  it("show and edit HA's 'any state', which is null", () => {
    const block = trigger({ ...STATE, to: null });

    expect(shown(block.chips)).toEqual(["Lampe", "zu: beliebiger Zustand"]);
    expect(editOf(block, "to")).toMatchObject({ value: null, isRemovable: true });
    expect(addable(block)).toEqual(["attribute", "from", "for"]);
    // With an attribute HA has no such thing
    const edit = editOf(trigger({ ...STATE, attribute: "brightness", to: "5" }), "to");
    expect(edit.editor).not.toHaveProperty("hasAny", true);
  });

  it("that hold an object stay as they are", () => {
    for (const to of [{ a: 1 }, [{ a: 1 }]]) {
      const chip = trigger({ ...STATE, to }).chips[1];

      expect(chip?.label).toBe("zu");
      expect(chip?.edit).toBeUndefined();
    }
    expect(editOf(trigger({ ...STATE, to: "{{ x }}" }), "to").editor).toEqual({ type: "template" });
  });

  it("of a condition have no 'for' together with an attribute, HA refuses that", () => {
    const base = { condition: "state", entity_id: "light.a", state: "on" };

    expect(addable(condition(base))).toEqual(["attribute", "for"]);
    expect(addable(condition({ ...base, attribute: "x" }))).toEqual([]);
  });
});

describe("limits", () => {
  const limit = (above: unknown, kind: "trigger" | "condition" = "trigger") => {
    const raw = { [kind]: "numeric_state", entity_id: "sensor.grenze", above };

    return editOf(kind === "trigger" ? trigger(raw) : condition(raw), "above");
  };

  it("are a number or the value of an entity", () => {
    for (const kind of ["trigger", "condition"] as const) {
      expect(limit(5, kind)).toMatchObject({ variant: "number", editor: { type: "number" } });
      expect(limit("sensor.grenze", kind)).toMatchObject({
        variant: "entity",
        editor: { type: "entity", domains: ["sensor", "input_number", "number"] },
      });
      expect(limit(5, kind).variants?.map(({ key, label }) => [key, label])).toEqual([
        ["number", "Feste Zahl"],
        ["entity", "Wert einer Entität"],
      ]);
    }
    // A number written as text stays text
    expect(limit("30")).toMatchObject({ variant: "number", editor: { type: "text" } });
    expect(limit(undefined)).toMatchObject({ variant: "number", editor: { type: "number" } });
  });

  it("name the entity", () => {
    const block = trigger({
      trigger: "numeric_state",
      entity_id: "light.a",
      below: "sensor.grenze",
    });

    expect(shown(block.chips)).toEqual(["Lampe", "unter: Grenze"]);
  });

  it("show the template HA reads the value with, which can be added and removed", () => {
    for (const block of [
      trigger({
        trigger: "numeric_state",
        entity_id: "light.a",
        above: 5,
        value_template: "{{ 1 }}",
      }),
      condition({
        condition: "numeric_state",
        entity_id: "light.a",
        above: 5,
        value_template: "{{ 1 }}",
      }),
    ]) {
      expect(shown(block.chips)).toContain("Template: {{ 1 }}");
      expect(editOf(block, "value_template").isRemovable).toBe(true);
    }
    expect(addable(trigger({ trigger: "numeric_state", entity_id: "light.a", above: 5 }))).toEqual([
      "attribute",
      "below",
      "value_template",
      "for",
    ]);
    // A template trigger cannot do without
    const template = trigger({ trigger: "template", value_template: "{{ 1 }}" });
    expect(editOf(template, "value_template").isRemovable).toBe(false);
  });
});

describe("times", () => {
  const SOURCE = {
    type: "entity",
    domains: ["input_datetime", "sensor"],
    isMultiple: false,
    deviceClasses: { sensor: "timestamp" },
  };

  it("of a trigger are one or several, or come from a helper or sensor", () => {
    for (const at of ["07:00:00", "07:00", ["07:00:00", "08:00:00"]]) {
      expect(editOf(trigger({ trigger: "time", at }), "at")).toMatchObject({
        value: at,
        variant: "time",
        editor: { type: "rows", input: "time" },
        isRemovable: false,
      });
    }

    const block = trigger({ trigger: "time", at: "input_datetime.wecker" });
    expect(shown(block.chips)).toEqual(["um: Wecker"]);
    expect(editOf(block, "at")).toMatchObject({ variant: "timeEntity", editor: SOURCE });

    const missing = trigger({ trigger: "time" });
    expect(missing.chips[0]?.isMissing).toBe(true);
    expect(editOf(missing, "at").variants?.map(({ key }) => key)).toEqual(["time", "timeEntity"]);
  });

  it("name the helpers in a list of times", () => {
    const at = ["07:00:00", "input_datetime.wecker"];
    const block = trigger({ trigger: "time", at });

    expect(shown(block.chips)).toEqual(["um: 07:00:00, Wecker"]);
    expect(editOf(block, "at").editor).toMatchObject({
      names: { "input_datetime.wecker": "Wecker" },
    });
  });

  it("from a helper may have an offset, which turns the value into an object", () => {
    const block = trigger({ trigger: "time", at: "input_datetime.wecker" });
    const added = block.addable.find(({ title }) => title === "Versatz");

    expect(added?.editor).toEqual({ type: "duration", sign: "offset", isText: true });
    expect(added?.path.slice(2)).toEqual(["at"]);
    expect(added?.wrap?.("-00:05:00")).toEqual({
      entity_id: "input_datetime.wecker",
      offset: "-00:05:00",
    });
    // A fixed time has none
    expect(addable(trigger({ trigger: "time", at: "07:00:00" }))).toEqual(["weekday"]);
  });

  it("with an offset are two values: the helper and how far from it", () => {
    const at = { entity_id: "sensor.naechster_alarm", offset: "-00:05:00", extra: 1 };
    const block = trigger({ trigger: "time", at });

    expect(shown(block.chips)).toEqual(["um: Nächster Alarm", "Versatz: 5 min vorher"]);
    expect(editOf(block, "at", "entity_id")).toMatchObject({
      value: "sensor.naechster_alarm",
      variant: "timeEntity",
      editor: SOURCE,
      isRemovable: false,
    });
    // A fixed time takes the place of the whole object
    const [time] = editOf(block, "at", "entity_id").variants ?? [];
    expect(time?.path.slice(2)).toEqual(["at"]);
    const offset = block.chips[1]?.edit;
    expect(offset).toMatchObject({
      value: "-00:05:00",
      isRemovable: true,
      editor: { type: "duration", sign: "offset", isText: true },
    });
    // It is given together with its helper; what else is there stays
    expect(offset?.path.slice(2)).toEqual(["at"]);
    const { entity_id, extra } = at;
    expect(offset?.wrap?.("00:01:00")).toEqual({ entity_id, offset: "00:01:00", extra });
    expect(offset?.wrap?.(undefined)).toEqual({ entity_id, extra });
    const plain = trigger({ trigger: "time", at: { entity_id, offset: "-00:05:00" } });
    expect(plain.chips[1]?.edit?.wrap?.(undefined)).toBe(entity_id);

    const without = trigger({ trigger: "time", at: { entity_id: "input_datetime.wecker" } });
    expect(shown(without.chips)).toEqual(["um: Wecker"]);
    expect(addable(without)).toEqual(["weekday", "at"]);
    const [, added] = without.addable;
    expect(added?.wrap?.("00:01:00")).toEqual({
      entity_id: "input_datetime.wecker",
      offset: "00:01:00",
    });
  });

  it("that HA has no editor for stay as they are", () => {
    for (const at of [{ a: 1 }, ["07:00:00", { entity_id: "sensor.grenze" }]]) {
      expect(trigger({ trigger: "time", at }).chips[0]?.edit).toBeUndefined();
    }
    expect(editOf(trigger({ trigger: "time", at: "{{ x }}" }), "at").editor).toEqual({
      type: "template",
    });
  });

  it("of a trigger can be limited to weekdays", () => {
    const block = trigger({ trigger: "time", at: "07:00:00", weekday: ["mon", "tue"] });

    expect(shown(block.chips)).toEqual(["um: 07:00:00", "Wochentage: Mo, Di"]);
    expect(editOf(block, "weekday")).toMatchObject({ isRemovable: true });
  });

  it("of a condition come from a clock or from a helper", () => {
    const block = condition({ condition: "time", after: "input_datetime.wecker", before: "08:00" });

    expect(shown(block.chips)).toEqual(["nach: Wecker", "vor: 08:00"]);
    expect(editOf(block, "after")).toMatchObject({
      variant: "timeEntity",
      editor: { ...SOURCE, domains: ["input_datetime", "time", "sensor"] },
    });
    expect(editOf(block, "before")).toMatchObject({ variant: "time", editor: { type: "time" } });
  });

  it("of a pattern can be added and removed one by one", () => {
    const block = trigger({ trigger: "time_pattern", minutes: "/5" });

    expect(editOf(block, "minutes").isRemovable).toBe(true);
    expect(addable(block)).toEqual(["hours", "seconds"]);
  });

  it("of the sun condition have an offset each, once the time is there", () => {
    const block = condition({
      condition: "sun",
      after: "sunset",
      after_offset: "-00:30:00",
      before: "sunrise",
    });

    expect(shown(block.chips)).toEqual([
      "nach: Sonnenuntergang",
      "Versatz: 30 min vorher",
      "vor: Sonnenaufgang",
    ]);
    expect(editOf(block, "after_offset").editor).toEqual({ type: "duration", sign: "offset" });
    expect(addable(block)).toEqual(["before_offset"]);
    expect(addable(condition({ condition: "sun", after: "sunset" }))).toEqual([
      "after_offset",
      "before",
    ]);
  });
});

describe("milliseconds", () => {
  it("have a field where HA's editor has one, and wherever the value needs it", () => {
    const delay = (value: unknown) => action({ delay: value }).chips[0]?.edit?.editor;
    const withField = { type: "duration", hasMilliseconds: true };

    for (const value of ["00:05:00", 90, { seconds: 1.5 }, { milliseconds: 400 }, "00:00:01.5"]) {
      expect(delay(value)).toEqual(withField);
    }
    expect(
      editOf(action({ wait_template: "{{ 1 }}", timeout: "00:01:00" }), "timeout").editor,
    ).toEqual(withField);

    // "für" has none in HA, but a value with a fraction can still be changed
    const held = (value: unknown) => editOf(trigger({ ...STATE, for: value }), "for").editor;
    expect(held("00:05:00")).toEqual({ type: "duration" });
    expect(held({ milliseconds: 500 })).toEqual(withField);

    // Finer than a millisecond: shown only
    expect(delay({ seconds: 0.0005 })).toBeUndefined();
    expect(shown(action({ delay: { seconds: 1.5 } }).chips)).toEqual(["1,5 s"]);
  });
});

describe("events, zones and triggers", () => {
  it("take one or several event types", () => {
    for (const type of ["a", ["a", "b"]]) {
      expect(editOf(trigger({ trigger: "event", event_type: type }), "event_type")).toMatchObject({
        value: type,
        editor: { type: "rows", input: "text" },
      });
    }
  });

  it("keep the large field for an event type of several lines; a row would drop the breaks", () => {
    const event = (type: unknown) => trigger({ trigger: "event", event_type: type }).chips[0]?.edit;

    expect(event("a\nb")?.editor).toEqual({ type: "text", isMultiline: false });
    expect(event(["a\nb"])).toBeUndefined();
  });

  it("take one or several zones, by name", () => {
    const base = { condition: "zone", entity_id: "person.x" };
    const block = condition({ ...base, zone: ["zone.home", "zone.work"] });

    expect(shown(block.chips)).toContain("Zone: Zuhause, Arbeit");
    expect(editOf(block, "zone").editor).toEqual({
      type: "entity",
      domains: ["zone"],
      isMultiple: true,
    });
    expect(editOf(condition({ ...base, zone: "zone.home" }), "zone").editor).toMatchObject({
      isMultiple: true,
    });
  });

  it("offer the IDs of the automation's triggers", () => {
    const flow = display({
      triggers: [
        { trigger: "time", at: "07:00:00", id: "morgens" },
        { trigger: "time", at: "20:00:00", id: "abends" },
        { trigger: "time", at: "21:00:00" },
      ],
      conditions: [
        { condition: "trigger", id: "morgens" },
        { condition: "trigger", id: ["morgens", "abends"] },
      ],
    });
    const editors = flow.conditions.map((block) => editOf(block, "id").editor);

    expect(editors).toEqual([
      { type: "values", suggestions: ["morgens", "abends"] },
      { type: "values", suggestions: ["morgens", "abends"] },
    ]);
  });
});

describe("fields HA takes a default for", () => {
  const wait = (rest: BlockConfig) => action({ wait_template: "{{ 1 }}", ...rest });

  it("say apart what happens at the end of a wait, once it can end", () => {
    const FIELD = "bei Zeitüberschreitung fortfahren";

    expect(shown(wait({}).defaults)).toEqual([]);
    for (const value of [undefined, true]) {
      const block = wait({ timeout: "00:01:00", continue_on_timeout: value });

      expect(shown(block.defaults)).toEqual([`${FIELD}: ja`]);
      expect(editOf(block, "continue_on_timeout")).toMatchObject({
        editor: { type: "boolean" },
        value,
        fallback: true,
      });
      expect(shown(block.chips)).toEqual(["Template: {{ 1 }}", "höchstens: 1 min"]);
    }
    const stopped = wait({ timeout: "00:01:00", continue_on_timeout: false });
    expect(shown(stopped.chips)).toContain(`${FIELD}: nein`);
    expect(stopped.defaults).toEqual([]);
    // Nothing HA would take
    expect(wait({ timeout: "00:01:00", continue_on_timeout: null }).defaults).toEqual([]);
    // Without a timeout the default means nothing; what differs is still shown
    expect(shown(wait({ continue_on_timeout: true }).chips)).toEqual(["Template: {{ 1 }}"]);
    expect(wait({ continue_on_timeout: true }).defaults).toEqual([]);
    expect(shown(wait({ continue_on_timeout: false }).chips)).toContain(`${FIELD}: nein`);
  });

  it("say apart whether stopping is an error", () => {
    const block = action({ stop: "Ende" });

    expect(shown(block.chips)).toEqual(["Ende"]);
    expect(shown(block.defaults)).toEqual(["wegen eines Fehlers: nein"]);
    expect(addable(block)).toEqual(["response_variable"]);

    // HA takes either an error or a response
    const failed = action({ stop: "Ende", error: true });
    expect(shown(failed.chips)).toEqual(["Ende", "wegen eines Fehlers: ja"]);
    expect(addable(failed)).toEqual([]);

    const answer = action({ stop: "Ende", response_variable: "x" });
    expect(shown(answer.chips)).toEqual(["Ende", "Antwort-Variable: x"]);
    expect(answer.defaults).toEqual([]);
    expect(editOf(answer, "response_variable").isRemovable).toBe(true);
    const both = action({ stop: "Ende", error: false, response_variable: "x" });
    expect(shown(both.chips)).toEqual(["Ende", "Antwort-Variable: x"]);
    expect(both.defaults).toEqual([]);
  });

  it("leave 'no error' out instead of writing it, since older HA refuses it next to a response", () => {
    /** What the editor writes for this choice at this place, as the flow view applies it. */
    const written = (edit: ChipEdit, value: boolean) => (edit.wrap ? edit.wrap(value) : value);
    const failed = editOf(action({ stop: "Ende", error: true }), "error");
    const quiet = editOf(action({ stop: "Ende" }), "error");

    expect(written(failed, false)).toBeUndefined();
    expect(written(failed, true)).toBe(true);
    expect(written(quiet, true)).toBe(true);
    expect(written(quiet, false)).toBeUndefined();
    // As it is written it stays, as long as nobody changes it
    expect(editOf(action({ stop: "Ende", error: false }), "error").value).toBe(false);
  });
});

describe("the last limit of a numeric state (R36-6)", () => {
  it("keeps „Entfernen“ grey on the only limit, with the reason; with both either may go", () => {
    for (const block of [
      trigger({ trigger: "numeric_state", entity_id: "sensor.lux", below: 30 }),
      condition({ condition: "numeric_state", entity_id: "sensor.lux", below: 30 }),
    ]) {
      expect(editOf(block, "below")).toMatchObject({ isRemovable: true, keepReason: "lastLimit" });
    }
    const both = trigger({
      trigger: "numeric_state",
      entity_id: "sensor.lux",
      above: 5,
      below: 30,
    });
    expect(editOf(both, "below").keepReason).toBeUndefined();
    expect(editOf(both, "above").keepReason).toBeUndefined();
  });
});
