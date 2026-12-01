import { describe, expect, it } from "vitest";

import type { BlockChip, CatalogField, DisplayBlock, EditorCatalog, Flow } from "@/types/editor";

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
    before: (duration) => `${duration} vorher`,
    after: (duration) => `${duration} nachher`,
  },
  behaviors: {
    trigger: {
      each: { label: "Jedes", hint: "Einmal für jedes Ziel" },
      first: { label: "Erstes", hint: "Beim ersten Ziel" },
      all: { label: "Alle", hint: "Sobald alle Ziele" },
    },
    condition: {
      any: { label: "Beliebiges", hint: "Wenn ein beliebiges Ziel" },
      all: { label: "Alle", hint: "Wenn alle Ziele" },
    },
  },
  titles: { mqtt: "MQTT" },
  labels: { topic: "Topic", payload: "Payload", value_template: "Template", qos: "QoS" },
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
};

function field(options: Partial<CatalogField> & { name: string }): CatalogField {
  return { description: null, required: true, selector: null, ...options };
}

const BEHAVIOR = field({
  name: "Auslösen, sobald",
  default: "each",
  selector: { automation_behavior: { mode: "trigger" } },
});
const FOR = field({
  name: "Für mindestens",
  default: "00:00:00",
  selector: { duration: { enable_second: true } },
});

const catalog: EditorCatalog = {
  triggers: {
    "light.turned_on": {
      name: "Leuchte eingeschaltet",
      description: null,
      target: { entity: [{ domain: ["light"] }] },
      fields: { behavior: BEHAVIOR, for: FOR },
    },
    "sun.dusk": {
      name: "Dämmerung",
      description: null,
      target: null,
      fields: {
        offset: field({
          name: "Versatz",
          default: { days: 0, hours: 0, minutes: 0, seconds: 0 },
          selector: { duration: { mode: "offset", enable_day: true, enable_second: true } },
        }),
        type: field({
          name: "Art",
          default: "civil",
          selector: {
            select: {
              options: [
                { value: "civil", label: "Bürgerliche Dämmerung" },
                { value: "nautical", label: "Nautische Dämmerung" },
              ],
            },
          },
        }),
      },
    },
    mqtt: {
      name: "MQTT-Nachricht",
      description: null,
      target: null,
      fields: {
        payload: field({ name: "Nutzlast", required: false, selector: { text: {} } }),
        topic: field({ name: "Thema", selector: { text: {} } }),
      },
    },
  },
  conditions: {
    "light.is_on": {
      name: "Leuchte an",
      description: null,
      target: { entity: [{ domain: ["light"] }] },
      fields: {
        behavior: field({
          name: "Bestanden, wenn",
          default: "any",
          selector: { automation_behavior: { mode: "condition" } },
        }),
      },
    },
  },
  actions: {
    "recorder.purge": {
      name: "Bereinigen",
      description: null,
      target: null,
      fields: {
        keep_days: field({
          name: "Tage behalten",
          required: false,
          selector: { number: { unit_of_measurement: "Tage" } },
        }),
        repack: field({
          name: "Neu packen",
          required: false,
          default: false,
          selector: { boolean: {} },
        }),
        // HA has a default for it, but a chip cannot edit it
        extra: field({ name: "Extra", default: { a: 1 }, selector: { object: {} } }),
      },
    },
  },
};

type BlockConfig = Record<string, unknown>;

function display(config: Record<string, unknown>, known: EditorCatalog | null = catalog) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config,
    entityNames: { "light.a": "A", "light.b": "B" },
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: known, texts });
}

function trigger(raw: BlockConfig, known: EditorCatalog | null = catalog): DisplayBlock {
  const [block] = display({ triggers: [raw] }, known).triggers;
  if (!block) throw new Error("no trigger");

  return block;
}

function action(raw: BlockConfig): DisplayBlock {
  const [block] = display({ actions: [raw] }).actions;
  if (!block) throw new Error("no action");

  return block;
}

const shown = (chips: BlockChip[] | undefined) =>
  chips?.map(({ label, text }) => (label ? `${label}: ${text}` : text));

const LIGHTS = { target: { entity_id: ["light.a", "light.b"] } };
const lightOn = (options: BlockConfig, target: BlockConfig = LIGHTS) =>
  trigger({ trigger: "light.turned_on", ...target, options });

describe("fields at HA's default", () => {
  it("stand apart, each with the editor of its place in the config", () => {
    const block = lightOn({ behavior: "each", for: "00:00:00" });

    expect(shown(block.chips)).toEqual(["A, B"]);
    expect(shown(block.defaults)).toEqual(["Auslösen, sobald: Jedes", "Für mindestens: 0 s"]);
    expect(block.defaults.map((chip) => chip.edit)).toMatchObject([
      { path: ["triggers", 0, "options", "behavior"], value: "each", isRemovable: false },
      { path: ["triggers", 0, "options", "for"], value: "00:00:00", isRemovable: false },
    ]);
    expect(block.addable).toEqual([]);
  });

  it("move to the sentence once they differ", () => {
    const block = lightOn({ behavior: "first", for: "00:05:00" });

    expect(shown(block.chips)).toEqual([
      "A, B",
      "Auslösen, sobald: Erstes",
      "Für mindestens: 5 min",
    ]);
    expect(block.defaults).toEqual([]);
  });

  it("are what HA takes while a required field is not set; the editor starts with it", () => {
    const block = lightOn({});

    expect(shown(block.defaults)).toEqual(["Auslösen, sobald: Jedes", "Für mindestens: 0 s"]);
    expect(block.defaults.map((chip) => chip.edit)).toMatchObject([
      { value: undefined, fallback: "each" },
      { value: undefined, fallback: "00:00:00" },
    ]);
    // Nothing is offered twice
    expect(block.addable).toEqual([]);
  });

  it("count as the default in every spelling of the same duration", () => {
    for (const value of ["00:00", 0, { hours: 0, minutes: 0, seconds: 0 }]) {
      const block = lightOn({ behavior: "each", for: value });

      expect(shown(block.chips)).toEqual(["A, B"]);
      expect(shown(block.defaults)).toContain("Für mindestens: 0 s");
      expect(block.defaults[1]?.edit?.value).toEqual(value);
    }
  });

  it("leave optional fields that are not set behind the plus", () => {
    const unset = action({ action: "recorder.purge", data: {} });
    expect(unset.defaults).toEqual([]);
    expect(unset.addable.map((edit) => edit.title)).toEqual(["Tage behalten", "Neu packen"]);

    const set = action({ action: "recorder.purge", data: { repack: false } });
    expect(shown(set.chips)).toEqual([]);
    expect(shown(set.defaults)).toEqual(["Neu packen: nein"]);
    expect(set.defaults[0]?.edit?.isRemovable).toBe(true);
  });

  it("show the behavior only where several targets are possible, as HA does", () => {
    const defaultsFor = (target: BlockConfig) =>
      shown(lightOn({ behavior: "each", for: "00:00:00" }, target).defaults);
    const one = ["Für mindestens: 0 s"];
    const both = ["Auslösen, sobald: Jedes", ...one];

    expect(defaultsFor({ target: { entity_id: "light.a" } })).toEqual(one);
    expect(defaultsFor({ target: { entity_id: ["light.a"] } })).toEqual(one);
    expect(defaultsFor({})).toEqual(one);
    expect(defaultsFor({ target: { area_id: "flur" } })).toEqual(both);
    expect(defaultsFor({ target: { device_id: ["x"] } })).toEqual(both);
    expect(defaultsFor({ target: { floor_id: "eg" } })).toEqual(both);
    expect(defaultsFor({ target: { label_id: "nacht" } })).toEqual(both);

    // Set to something else it always shows
    const block = lightOn({ behavior: "all" }, { target: { entity_id: "light.a" } });
    expect(shown(block.chips)).toEqual(["A", "Auslösen, sobald: Alle"]);
  });
});

describe("HA's own words", () => {
  it("name what a behavior can be, and what it means", () => {
    expect(lightOn({}).defaults[0]?.edit?.editor).toEqual({
      type: "choice",
      isMultiple: false,
      options: [
        { value: "each", label: "Jedes", sub: "Einmal für jedes Ziel", isSubPlain: true },
        { value: "first", label: "Erstes", sub: "Beim ersten Ziel", isSubPlain: true },
        { value: "all", label: "Alle", sub: "Sobald alle Ziele", isSubPlain: true },
      ],
    });

    const [condition] = display({
      conditions: [{ condition: "light.is_on", ...LIGHTS, options: { behavior: "any" } }],
    }).conditions;
    expect(shown(condition?.defaults)).toEqual(["Bestanden, wenn: Beliebiges"]);
    expect(condition?.defaults[0]?.edit?.editor).toMatchObject({
      options: [{ value: "any" }, { value: "all" }],
    });
  });

  it("keep a behavior HA does not offer (any more)", () => {
    const block = lightOn({ behavior: "last" });

    expect(shown(block.chips)).toEqual(["A, B", "Auslösen, sobald: last"]);
    expect(block.chips[1]?.edit?.editor).toMatchObject({
      options: [{ value: "each" }, { value: "first" }, { value: "all" }, { value: "last" }],
    });
  });

  it("name the option of a select field", () => {
    const dusk = (type: unknown) => trigger({ trigger: "sun.dusk", options: { type } });

    expect(shown(dusk("nautical").chips)).toEqual(["Art: Nautische Dämmerung"]);
    expect(shown(dusk("civil").defaults)).toContain("Art: Bürgerliche Dämmerung");
    // Without words it stays as it is
    expect(shown(dusk("astronomical").chips)).toEqual(["Art: astronomical"]);
  });
});

describe("offsets", () => {
  const offset = (value: unknown) => trigger({ trigger: "sun.dusk", options: { offset: value } });

  it("read as before and after", () => {
    expect(shown(offset({ days: 0, hours: 0, minutes: 0, seconds: 0 }).defaults)).toContain(
      "Versatz: Kein Versatz",
    );
    expect(shown(offset("-00:30:00").chips)).toEqual(["Versatz: 30 min vorher"]);
    expect(shown(offset({ minutes: -30 }).chips)).toEqual(["Versatz: 30 min vorher"]);
    expect(shown(offset({ days: 1, hours: 2 }).chips)).toEqual(["Versatz: 1 d 2 h nachher"]);
    expect(shown(offset("{{ x }}").chips)).toEqual(["Versatz: {{ x }}"]);
  });

  it("can be edited in every spelling, also before", () => {
    const editor = { type: "duration", sign: "offset", hasDays: true };

    for (const value of ["-00:30:00", { minutes: -30 }, -1800, { days: -1 }, "00:30:00"]) {
      expect(offset(value).chips[0]?.edit?.editor).toEqual(editor);
    }
    expect(offset("{{ x }}").chips[0]?.edit?.editor).toEqual({ type: "template" });
  });
});

describe("MQTT", () => {
  const FLAT = { trigger: "mqtt", topic: "a/b", payload: "ON" };
  const OPTIONS = { trigger: "mqtt", options: { topic: "a/b", payload: "ON" } };

  it("is edited where its fields are, beside the trigger or under options", () => {
    const paths = (raw: BlockConfig) => trigger(raw).chips.map((chip) => chip.edit?.path);

    expect(shown(trigger(FLAT).chips)).toEqual(["Thema: a/b", "Nutzlast: ON"]);
    expect(paths(FLAT)).toEqual([
      ["triggers", 0, "topic"],
      ["triggers", 0, "payload"],
    ]);
    expect(shown(trigger(OPTIONS).chips)).toEqual(["Thema: a/b", "Nutzlast: ON"]);
    expect(paths(OPTIONS)).toEqual([
      ["triggers", 0, "options", "topic"],
      ["triggers", 0, "options", "payload"],
    ]);
  });

  it("does not take the keys every trigger may have for fields of its own", () => {
    const block = trigger({
      platform: "mqtt",
      id: "x",
      alias: "Name",
      enabled: true,
      variables: { a: 1 },
      note: "n",
      topic: "a/b",
      payload: "ON",
    });

    expect(shown(block.chips)).toEqual(["Thema: a/b", "Nutzlast: ON"]);
  });

  it("can be added, and asks for its topic", () => {
    const type = blockTypes({ section: "trigger", catalog, titles: {} }).find(
      ({ key }) => key === "mqtt",
    );
    expect(type?.label).toBe("MQTT-Nachricht");
    if (!type) return;

    const block = newBlock({ section: "trigger", type, catalog });
    expect(block).toEqual({ trigger: "mqtt" });
    expect(trigger(block).chips).toMatchObject([
      { text: "Thema", isMissing: true, edit: { path: ["triggers", 0, "options", "topic"] } },
    ]);
  });

  it("also offers what HA takes but does not describe", () => {
    const set = trigger({ ...FLAT, value_template: "{{ value }}", qos: 1 });

    expect(shown(set.chips)).toEqual([
      "Thema: a/b",
      "Nutzlast: ON",
      "Template: {{ value }}",
      "QoS: 1",
    ]);
    expect(set.chips.slice(2).map((chip) => chip.edit?.editor)).toEqual([
      { type: "template" },
      { type: "number", min: 0, max: 2, step: 1, unit: undefined },
    ]);
    expect(trigger(OPTIONS).addable.map((edit) => edit.path.slice(-1)[0])).toEqual([
      "value_template",
      "qos",
      "encoding",
    ]);
  });

  it("has words of its own where HA describes it without any", () => {
    // HA knows the trigger once an automation uses it, but has texts only with its integration
    const wordless = { ...catalog.triggers.mqtt!, name: "mqtt" };
    wordless.fields = {
      payload: { ...wordless.fields.payload!, name: null },
      topic: { ...wordless.fields.topic!, name: null },
    };
    const known = { ...catalog, triggers: { mqtt: wordless } };
    const block = trigger(FLAT, known);

    expect(
      blockTypes({ section: "trigger", catalog: known, titles: texts.titles }).map(
        ({ label }) => label,
      ),
    ).toContain("MQTT");
    expect(block.title).toBe("MQTT");
    expect(shown(block.chips)).toEqual(["Topic: a/b", "Payload: ON"]);
    expect(block.chips[0]?.edit?.title).toBe("Topic");
  });

  it("stays editable while HA does not describe it, e.g. without its integration", () => {
    for (const known of [null, { ...catalog, triggers: {} }]) {
      const block = trigger(FLAT, known);

      expect(block.title).toBe("MQTT");
      expect(shown(block.chips)).toEqual(["Topic: a/b", "Payload: ON"]);
      expect(block.chips.every((chip) => chip.edit)).toBe(true);
    }
  });
});
